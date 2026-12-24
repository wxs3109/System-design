# Key-Value Store: progressive design

For each change, explain:

> Pressure or failure → Why the current design fails → Minimal new mechanism → Guarantee obtained → Cost and boundary

Scope: one region, several racks or availability zones, opaque values up to 10 KB, point lookups by key. Assumptions are fixed in the [README](README.md#acceptable-nfr-design-assumptions).

## 1. Fix the external contract first

```text
get(key, consistency=QUORUM)            → [ (value, context) ... ] | NOT_FOUND | ERROR
put(key, value, context, consistency)   → OK | ERROR
delete(key, context, consistency)       → OK | ERROR
```

- `context` is an opaque version token (a Vector Clock in the default design). The client passes back the context it read, so the store knows which versions this write supersedes.
- `get` can return more than one value (siblings) when concurrent writes were not resolved. Under last-writer-wins (LWW), a successful lookup returns at most one live value.
- `ERROR` after a timeout does **not** mean "not written": the write may have reached fewer than $W$ replicas and can still become visible later. This Unknown Outcome is part of the contract; reuse the original value and context on retry. A new coordinator may still generate a sibling. For strict deduplication, retain a stable operation ID and its result. See [Idempotency, retry and deduplication](../../../02-core-concepts/06-idempotency-retry-and-deduplication/).

Three decisions are made before drawing anything:

1. **Values are opaque.** No partial update, no counters; that would need read-modify-write consistency we are not promising.
2. **Availability over linearizability for writes.** For a shopping cart, favor accepting writes when enough replicas respond and resolve conflicts later. If the interviewer wants linearizable keys, switch to the [leader-per-range model](01-key-value-store-the-main-line-of-progressive-design.md#alternative-a-leader-per-range-consensus).
3. **Consistency is per request.** The caller pays latency for stronger reads; the store does not pick one level for everyone.

## 2. Estimates that change decisions

| Quantity | Calculation | Result | Decision it drives |
|---|---|---|---|
| Logical data | $10^9 \times 1.1\text{ KB}$ | ≈ 1.1 TB | Fits on few disks; storage is **not** the dominant constraint |
| Raw data | $1.1\text{ TB} \times N{=}3 \times 1.5$ compaction headroom | ≈ 5 TB | ~140 GB per node at 36 nodes; the hot set can sit in page cache |
| Replica operations | reads $300\text{k} \times 3$ + writes $100\text{k} \times 3$ | ≈ 1.2 M ops/s | QPS, not bytes, sets the node count |
| Nodes for throughput | $1.2\text{M} / 50\text{k}$ per node | 24 | Base cluster size |
| Headroom | lose one of three racks (×1.5) | ≈ 36 nodes | Size so two racks carry peak alone |
| Write bandwidth | $100\text{k} \times 1.1\text{ KB} \times 3$ | ≈ 330 MB/s cluster, ~10 MB/s per node before compaction | Sequential log writes are easy; random in-place updates are not → LSM |
| Network per read | 3 replicas × 1 KB | small | Fan-out to all $N$ is affordable; it buys read repair and tail tolerance |

Reads are sent to all three replicas (or to $R$ plus a digest request to the rest), which is why replica reads are counted ×3. With values capped at 10 KB, a single request never dominates bandwidth; the tail comes from slow replicas and compaction, not size.

A larger data set can reverse the conclusion. At 100 TB logical and three copies (300 TB raw), 3 TB usable per node means at least 100 nodes before compaction and failure headroom. At 1 M client operations/s with three replica contacts per operation, that fleet averages 30 k replica operations/s per node. Compare both bounds and check skew before choosing a fleet size.

## 3. Minimal system: one node

A single process with an in-memory hash map plus an append-only log for durability. It is correct and linearizable because there is one copy and one serial order.

It fails on every pressure that follows: 1.1 TB exceeds the assumed memory budget, 400,000 client ops/s exceeds one node, and one crash means total unavailability. Stop here only if the data fits and downtime is acceptable.

## 4. Pressure: data and QPS exceed one node → partition by key

### Why modulo hashing fails

`node = hash(key) mod S` spreads load evenly, but when $S$ changes from 36 to 37, about $1 - 1/37 \approx 97\%$ of keys change owner. Rebalancing would copy almost the whole dataset while serving traffic.

### Minimal mechanism: consistent hashing with virtual nodes

Place the hash space on a ring. Each physical node takes many tokens (virtual nodes, e.g. 128–256 per node). A key belongs to the first token clockwise from `hash(key)`.

```mermaid
flowchart LR
    K["hash(user:42) = 0x5A.."] --> T1["token 0x5C.. (node B, vnode 17)"]
    T1 --> T2["next distinct node: D"]
    T2 --> T3["next distinct node on another rack: F"]
```

- Adding a node takes ownership of only the ranges adjacent to its new tokens: roughly $1/S$ of the data moves, pulled from many donors in parallel.
- Many virtual nodes smooth the load: with one token per node, range sizes vary a lot; with hundreds, the standard deviation drops to a few percent.
- Heterogeneous hardware gets more or fewer tokens.

Alternatives and costs:

| Option | Gain | Cost |
|---|---|---|
| Modulo hashing | Trivial | Near-total reshuffle on resize |
| Consistent hashing + vnodes (Dynamo, Cassandra) | Small movement, decentralized | Ring metadata per node, many small ranges to repair |
| Fixed number of partitions (e.g. 4,096) mapped to nodes by a directory (Riak, Couchbase style) | Simple ownership units, easy to move | Partition count fixed up front; directory must be replicated |
| Range partitioning with split/merge (Bigtable, CockroachDB) | Range scans, hot-range split | Needs a metadata service; sequential keys create write hot spots |

Choose consistent hashing with vnodes for a point-lookup store; mention range partitioning if scans are required. The general trade-off is in [Shard key and routing strategy](../../../02-core-concepts/08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md) and [Rebalancing, migration and failure](../../../02-core-concepts/08-partition-sharding-and-hotspot/03-rebalancing-migration-and-failure.md).

Request routing: the client library or any node can compute the owner from the ring. A client that knows the ring saves one hop; an "any node can coordinate" model keeps clients simple. Both are fine; the ring itself is spread by gossip (see [membership and repair](01-key-value-store-the-main-line-of-progressive-design.md#8-pressure-replicas-drift-during-failures--membership-detection-and-repair)).

Invariant protected: one preference list per key per ring version ([invariant 1](README.md#core-invariants)). Boundary: two nodes with different ring views can briefly disagree on ownership; do not assume overlap across ring versions. Repair differences after the move.

## 5. Pressure: a node dies and its keys vanish → replication

### Minimal mechanism

Store each key on the first $N=3$ **distinct physical nodes** clockwise, skipping vnodes of a node already chosen and preferring different racks or zones. That list is the preference list.

Why $N=3$: with independent node failures, losing three specific nodes at once is rare; with rack awareness, a whole-rack outage still leaves two copies. $N=5$ is used for metadata that must survive two simultaneous failures plus maintenance.

### First attempt: write to all $N$ synchronously

Correct but brittle: latency equals the slowest replica, and one dead node blocks writes for every key it holds a copy of, about $3/36 \approx 8.3\%$ of all keys. Asynchronous replication to the other two (ack after one) is fast but loses acknowledged writes when that one node dies before copying.

## 6. Pressure: latency and availability vs consistency → tunable quorum

### Minimal mechanism

The coordinator sends the request to all $N$ replicas and returns once:

- writes: $W$ distinct replicas have durably flushed the write to their commit logs;
- reads: $R$ replicas have answered; the coordinator returns the newest version(s).

```mermaid
sequenceDiagram
    participant C as Client
    participant K as Coordinator
    participant A as Replica A
    participant B as Replica B
    participant D as Replica C (slow)
    C->>K: put(k, v, ctx)
    K->>A: write v
    K->>B: write v
    K->>D: write v
    A-->>K: ack
    B-->>K: ack (W=2 reached)
    K-->>C: OK
    D-->>K: ack (late, ignored for latency)
```

With a fixed set of $N$ replicas, $R + W > N$ means a read must contact at least one replica that acknowledged the last completed write. For example, if A and B took the write and B and C answer the read, B carries the update. Choosing the latest value still requires comparing versions and ruling out conflicting writes. Common settings with $N=3$:

| W | R | Behaviour |
|---|---|---|
| 2 | 2 | Default; tolerates one slow or dead replica on both paths |
| 1 | 3 | Fast writes, reads must reach everyone (rare) |
| 3 | 1 | Fast reads, any replica loss blocks writes |
| 1 | 1 | Eventual consistency, lowest latency; caches, metrics |

Waiting for the fastest 2 of 3 also cuts tail latency: one slow replica need not delay the response if the other two respond promptly. See [Tail latency and fan-out](../../../02-core-concepts/02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md).

### What $R+W>N$ does not promise

Overlap is not the same as a single global order:

1. **Sloppy quorum breaks overlap** (see [membership and repair](01-key-value-store-the-main-line-of-progressive-design.md#8-pressure-replicas-drift-during-failures--membership-detection-and-repair)): the $W$ acks may come from stand-in nodes outside the preference list.
2. **Failed writes are not rolled back.** A write that reached 1 of 3 and timed out stays there; a later read may or may not return it.
3. **Concurrent read during a write** can see new on one read and old on the next (no linearizability) and read repair alone is not a general linearizability guarantee.
4. **LWW with clock skew** can let an older write win.
5. **Membership change** shifts the preference list; old and new sets may not overlap during the move.

Quorum intersection alone guarantees neither session-level read-your-writes across routing changes nor linearizability. The theory lives in [Replication, Quorum and conflict handling](../../../02-core-concepts/03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md) and [CAP, partition and PACELC](../../../02-core-concepts/03-cap-and-consistency-model/02-cap-partition-and-pacelc.md).

## Alternative: a leader per range (consensus)

Use a consensus group per range. A leader orders writes and commits them through a majority. For a linearizable read, confirm leadership with a quorum and wait until the committed read position is applied, or use a proven lease protocol with its timing assumptions.

| Dimension | Leaderless quorum | Leader per range (Raft) |
|---|---|---|
| Write availability under partition | Only if enough eligible replicas or stand-ins respond | Only the side holding the majority writes |
| Consistency | Eventual / tunable, conflicts possible | Linearizable per key, no siblings |
| Latency | Coordinator waits for the required responses | Leader routing and majority replication; election delay on failure |
| Complexity | Conflict resolution and repair | Consensus, leader election, range splits |

Decision for this case: leaderless, because write availability is first priority. If the requirement is compare-and-set or "never show stale", choose Raft per range and replace [sibling conflict resolution](01-key-value-store-the-main-line-of-progressive-design.md#7-pressure-concurrent-writes-and-partitions--versions-and-conflict-policy) with a committed order. You still need [membership and repair](01-key-value-store-the-main-line-of-progressive-design.md#8-pressure-replicas-drift-during-failures--membership-detection-and-repair).

## 7. Pressure: concurrent writes and partitions → versions and conflict policy

With multiple coordinators and no leader, two clients can write the same key at once, or one write can land on the minority side of a partition. Replicas then hold different values. The store must decide which one wins.

### Option A: Last-Writer-Wins (LWW)

Order versions by timestamp with a deterministic tie-breaker. Each replica selects the maximum under that order.

Cost: concurrent writes lose data silently. Cart example: client 1 adds "book", client 2 adds "pen" from the same base; LWW keeps only one. Clock skew of a few ms can also let the earlier write win. Acceptable for immutable or overwrite-only values (session blobs, latest profile picture), not for merges.

### Option B: Vector Clocks + siblings (default here)

Each version carries a vector of `(node, counter)` pairs. If one vector dominates the other, the older is discarded; if neither dominates, both are kept as siblings and returned to the client, which merges (union of cart items) and writes back with the merged context.

```text
v1 [A:1]          ← client 1 writes via A
v2 [A:2]          ← client 1 updates via A          (v2 supersedes v1)
v3 [A:2, B:1]     ← client 2 writes via B, read v2  (supersedes v2)
v4 [A:3]          ← client 1 writes via A, read v2  (concurrent with v3 → siblings)
```

A reader merges both siblings using their combined context `[A:3, B:1]`. Writing the merged value through A produces `v5 [A:4, B:1]`, which supersedes both `v3` and `v4`.

Cost: the client must know how to merge; vectors grow with the number of coordinators. Blind truncation can break causal comparisons, so this design keeps full context. Details and alternatives (CRDTs, dotted version vectors) are in [optional: Versioning and conflict resolution](optional/optional-versioning-and-conflict-resolution.md).

Interview default: offer LWW for simple overwrites and Vector Clocks when updates are merges; ask which the product needs. This keeps [invariant 4](README.md#core-invariants) honest: either siblings preserve the write, or the doc states that LWW drops it.

### Deletes

A delete writes a tombstone with a version. If the tombstone were removed immediately, a replica that missed the delete would later "repair" the old value back (resurrection). Keep tombstones until all replicas that might return stale data have repaired or been rebuilt. A grace period alone is not proof of repair — [invariant 5](README.md#core-invariants).

## 8. Pressure: replicas drift during failures → membership, detection and repair

### Who is alive: gossip + accrual failure detector

A central membership service is a single point of failure and a hot spot. Instead each node, every second, exchanges its membership table (node, heartbeat counter, status, tokens) with one or a few random peers. Information spreads to all $S$ nodes in $O(\log S)$ rounds, a few seconds for 36 nodes.

A fixed timeout ("dead after 3 s") misfires under GC pauses and network jitter. The Phi Accrual failure detector keeps the distribution of heartbeat inter-arrival times and outputs a suspicion level $\phi$; a node is treated as down when $\phi$ exceeds a threshold (e.g. 8). Detection adapts to each link's normal jitter.

Important separation: "suspected down" only affects request routing (who is in the quorum right now). Permanent removal of a node and reassignment of its tokens is an operator or controller decision, because moving data for a transient failure is expensive and can cascade.

Seed nodes and the ring configuration need a small strongly consistent store in practice; see [Service discovery, configuration and coordination](../../../04-Infrastructure-Components/09-service-discovery-configuration-and-coordination/README.md).

### Temporary failure: sloppy quorum + hinted handoff

If replica C is down, the coordinator writes C's copy to the next healthy node D on the ring with a hint "belongs to C". A write succeeds only if $W$ eligible nodes actually acknowledge. When gossip shows C is back, D replays the hints and removes them after C confirms persistence.

- Gain: writes stay available during short outages.
- Cost: the quorum is no longer the preference list, so $R+W>N$ overlap is not guaranteed in that window. Limit hint accumulation and trigger repair when a node stays down. Do not discard the last durable copy of an acknowledged write; anti-entropy cannot recreate absent data.
- Strict mode: callers who need overlap can disable sloppy quorum and accept `ERROR`.

### Repairs: three mechanisms for three windows

| Mechanism | Trigger | Covers | Cost |
|---|---|---|---|
| Hinted handoff | Replica temporarily down at write time | Short outages (minutes–hours) | Hint storage on stand-ins |
| Read repair | A read sees stale replicas among the $N$ answers | Hot keys, quickly | Extra writes on the read path; cold keys never repaired |
| Anti-entropy with Merkle Trees | Background, per key range | Everything else, including lost hints and disk rebuilds | Tree build CPU and I/O; run off-peak |

Merkle Tree anti-entropy: each replica builds a hash tree over a key range (leaves = hashes of key buckets). Two replicas compare roots; if equal, the range is in sync; otherwise they descend only into differing subtrees and exchange just the differing keys. Comparison traffic is proportional to the difference, not to the range size.

```mermaid
flowchart TD
    Root["root hash (range 0x00–0x3F)"] --> L["left half hash"]
    Root --> Rt["right half hash"]
    L --> L1["bucket 1 ✓"]
    L --> L2["bucket 2 ✗ → exchange keys"]
    Rt --> R1["bucket 3 ✓"]
    Rt --> R2["bucket 4 ✓"]
```

Permanent node loss: the operator removes the node; its ranges go to the next nodes on the ring, which stream data from the surviving replicas. With vnodes, many nodes share the rebuild, so rebuilding ~140 GB takes minutes instead of hours on one disk. The general failure model is in [Replication, failover and disaster recovery](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md).

## 9. Pressure: random writes on disk → LSM storage engine

Each node absorbs about 300,000 / 36 ≈ 8,300 replica writes/s on average, ~12,500/s with a rack down, plus compaction rewriting the same bytes several times. In-place B-Tree updates mean random page writes and write-ahead log writes; an LSM Tree turns them into sequential I/O.

```mermaid
flowchart TB
    W["write"] --> Log["Commit Log, fsync / group commit"]
    Log --> MT["Memtable, sorted in memory"]
    MT -->|full, e.g. 64 MB| Flush["Flush to immutable SSTable"]
    Flush --> L0[("L0 SSTables")]
    L0 -->|compaction| L1[("L1 ... Ln sorted runs")]
    Rd["read"] --> MT
    Rd --> BF{Bloom Filter per SSTable}
    BF -->|maybe| L0
    BF -->|maybe| L1
```

- Write path: append to the commit log, insert into the memtable, ack. Durability comes from the log; group commit batches fsyncs (e.g. every 1–10 ms) and holds the acks until the batch is synced, trading a little latency for throughput. Acknowledging before the flush would violate the [durable quorum contract](README.md#core-invariants).
- Read path: memtable, then SSTables newest to oldest; a Bloom Filter per SSTable (~1% false-positive rate at ~10 bits/key) skips files that do not contain the key, and a sparse index plus block cache finds the block.
- Compaction merges SSTables and reclaims overwritten versions. Drop tombstones only after checking both repair coverage and older files. Leveled compaction lowers read and space amplification at higher write amplification; size-tiered does the opposite.

Why not a B-Tree engine: it is a fine choice for read-heavy, update-in-place workloads (InnoDB, WiredTiger). This workload has more reads than writes (3:1), but the write rate is still high: about 8,300 small replica writes/s on every node. The LSM's sequential writes handle that well. The cost is on the read side: a lookup may check several SSTables, so it depends on Bloom Filters, the block cache and compaction that keeps up. Compaction I/O can also hurt tail latency if not throttled. Details: [optional: LSM storage engine](optional/optional-lsm-storage-engine.md) and [Storage type and selection](../../../03-data-and-storage/03-storage-type-and-selection/README.md).

## 10. Pressure: hot keys and noisy tenants

Consistent hashing balances key **counts**, not key **popularity**. One viral key sends all its traffic to three nodes.

- Read-hot key: spread `ONE` reads across the three replicas. If that is not enough and callers accept stale values, a short-TTL [cache](../../../05-general-design-patterns/01-cache-read-path/README.md) at each coordinator absorbs repeated reads without contacting replicas. It may return an old value after a write or delete. Bypass it for `QUORUM` or `ALL`: a cache hit does not count as replica responses.
- Write-hot key: cannot be spread without changing the data model (split the key into sub-keys and merge on read). Say this instead of promising magic.
- Tenant isolation: per-tenant quotas at the coordinator and key prefixes; see [Hotspot and cross-shard operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md).

## 11. Failure windows summary

| Event | User-visible result | Recovery |
|---|---|---|
| One replica down | Quorum can still succeed; hints accumulate | Hinted handoff on return |
| One rack down | Quorum can still succeed with one replica per rack and spare capacity | Same, plus anti-entropy |
| Coordinator crashes mid-write | Unknown outcome: any subset of replicas may have the write | Retry with the original context; reconcile siblings and repair replicas |
| Network partition 2+1 racks | Each side needs enough reachable nodes for its write threshold; sloppy quorums may diverge | Anti-entropy after heal |
| Disk lost | Node rebuilds from replicas | Streaming from vnode peers |
| Tombstone GC'd before repair | Deleted value resurrects | Verify repair or rebuild before reclamation |
| Compaction backlog | Read p99 rises (more SSTables per read) | Throttle writes, add nodes, tune compaction |

## 12. Where to stop

The design is complete when: keys are partitioned with vnodes, replicated $N=3$ across racks, read and written by tunable quorum, versioned with a declared conflict policy, repaired by hints, read repair and Merkle anti-entropy, members tracked by gossip with accrual detection, and stored in an LSM engine. That covers the 45–60 minute interview.

Not on the main line, see [Parking Lot](PARKING-LOT.md): multi-region replication, transactions and compare-and-set, secondary indexes, range scans, tiered storage, backup and point-in-time restore.

Next: close this document and do [Review and Practice](02-key-value-store-review-and-practice.md).
