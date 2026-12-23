# Design a Distributed Key-Value Store

Grow a single-node map into a replicated, leaderless key-value store. Decide which failures still allow writes, how concurrent versions converge and when a consensus-backed leader is a better fit.

Start with the assumptions here. Follow the [design walkthrough](01-key-value-store-the-main-line-of-progressive-design.md), then try the [closed-book exercises](02-key-value-store-review-and-practice.md).

Deep dives on demand: [LSM storage engine](optional/optional-lsm-storage-engine.md) and [Versioning and conflict resolution](optional/optional-versioning-and-conflict-resolution.md). Cross-region replication, transactions and secondary indexes stay in the [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#functional-boundaries); [Service targets](#acceptable-nfr-design-assumptions) |
| Estimation | [Replica operations and storage](01-key-value-store-the-main-line-of-progressive-design.md#2-estimates-that-change-decisions) |
| API and Data Model | [Operations and versions](01-key-value-store-the-main-line-of-progressive-design.md#1-fix-the-external-contract-first); [Core model](#core-model) |
| High-Level Architecture | [Coordination and replication](#target-architecture-map) |
| Deep Dive | [Quorum reads and writes](01-key-value-store-the-main-line-of-progressive-design.md#6-pressure-latency-and-availability-vs-consistency--tunable-quorum); [Local storage](01-key-value-store-the-main-line-of-progressive-design.md#9-pressure-random-writes-on-disk--lsm-storage-engine) |
| Trade-offs and Extensions | [Hot keys](01-key-value-store-the-main-line-of-progressive-design.md#10-pressure-hot-keys-and-noisy-tenants); [When to stop](01-key-value-store-the-main-line-of-progressive-design.md#12-where-to-stop) |

## Case portrait

| Dimension | Focus |
|---|---|
| Primary Archetype | Partitioned replicated storage (stateful infrastructure) |
| Core invariants | An acknowledged write is durable on $W$ distinct nodes and can tolerate up to $W-1$ of those copies failing before repair; strict quorums overlap when $R+W>N$ on the same replica set; versions never silently drop a concurrent write unless the declared policy is last-writer-wins |
| Quality attribute priority | Availability of writes → Durability → p99 Latency → Tunable consistency |
| Traffic / Data Shape | Small values (≤ 10 KB, typical 1 KB), point lookups by key, 1:1 to 4:1 read/write, uneven key popularity |
| Failure strategy | Tolerate node loss with Sloppy Quorum + Hinted Handoff; repair with Read Repair and Anti-entropy (Merkle Tree); return an explicit error when fewer than $W$ (or $R$) replicas answer within the deadline |
| Security boundary | Authenticated clients only, per-tenant key prefix and quota, TLS between nodes; no per-key ACL in core scope |
| Key patterns | Consistent Hashing with virtual nodes, N-way replication, Quorum, Vector Clock / LWW, Gossip, Phi Accrual failure detection, LSM Tree, Merkle Tree |

## Functional boundaries

Core functions:

- `put(key, value, context)`, `get(key)`, `delete(key, context)` on opaque byte values.
- Per-request consistency level (`ONE`, `QUORUM`, `ALL`) within one region.
- Add and remove nodes without downtime; rebalance only a small fraction of keys.
- Keep accepting writes while a minority of nodes is down or partitioned.
- Optional TTL per key.

Out of scope:

- Multi-key transactions, secondary indexes, range scans across partitions (hash partitioning does not support them efficiently).
- Strongly consistent compare-and-set as the default path (see [Parking Lot](PARKING-LOT.md)).
- Multi-region active-active replication.
- A query language, a cache tier in front of the store, backup product and console.

## Acceptable NFR (design assumptions)

| Item | Assumption |
|---|---|
| Data | 1 billion keys × 1 KB average value + ~100 B key/metadata ≈ 1.1 TB logical |
| Replication | $N=3$ replicas → ≈ 3.3 TB raw, ≈ 5 TB provisioned with compaction headroom (~1.5×) |
| Traffic | Peak 300,000 reads/s and 100,000 writes/s in one region |
| Latency | p99 < 10 ms for `QUORUM` reads and writes inside a region |
| Availability | 99.99% for writes at `QUORUM` with one node or one rack lost |
| Durability | Acknowledged writes are on disk (WAL) on at least $W$ replicas |
| Node sizing | ~2 TB usable NVMe SSD, ~50,000 replica-level ops/s per node at target latency |

These numbers drive the design in the main line (about 36 nodes); they are not a product SLA.

## Core model

| Concept | Meaning |
|---|---|
| Token ring | Hash space $[0, 2^{64})$ treated as a circle; each physical node owns many virtual-node tokens |
| Preference list | The first $N$ distinct physical nodes clockwise from `hash(key)`; the first one is the usual coordinator |
| Coordinator | The node that handles a client request, fans out to replicas and waits for $W$ or $R$ answers |
| Version | Vector Clock (or a timestamp under LWW) attached to each value |
| Tombstone | A versioned delete marker retained until all potentially stale replicas have been repaired or rebuilt |
| Hint | A write held by a stand-in node for an unreachable replica |

## Target architecture map

```mermaid
flowchart TB
    Client --> Coord["Coordinator node"]
    Coord -->|replicate| R1[("Replica A")]
    Coord -->|replicate| R2[("Replica B")]
    Coord -->|replicate| R3[("Replica C")]
    subgraph Node["Every node"]
        WAL["Commit Log"] --> Mem["Memtable"]
        Mem --> SST["SSTables + Bloom Filters"]
    end
    R1 -.->|local write| WAL
    Gossip["Gossip membership + Phi Accrual"] -.-> Coord
    AE["Anti-entropy Merkle Tree"] -.-> R1
    AE -.-> R2
```

## Core invariants

1. Every key has exactly one preference list for a given ring version; all coordinators agree eventually through gossip.
2. A write is acknowledged only after $W$ replicas have persisted it to their commit log.
3. If $R + W > N$ and reads and writes both use the same fixed set of $N$ replicas without stand-ins, every quorum read intersects the latest acknowledged write.
4. Concurrent writes are either all preserved as siblings (Vector Clock) or resolved by a declared rule (LWW); never dropped by accident.
5. A delete is a versioned write. Keep its tombstone until every replica that could return the old value has been repaired or rebuilt. Elapsed time alone does not prevent resurrection.
6. Hinted data is delivered back to its home replica and does not count as permanent placement.
7. Node membership changes move only the key ranges adjacent to the changed tokens.

## Core topics

- Consistent hashing, virtual nodes and rebalancing cost.
- Replication factor, rack awareness and quorum arithmetic.
- Sloppy quorum vs strict quorum, and what $R+W>N$ does not promise.
- Vector Clocks vs Last-Writer-Wins vs consensus (Raft per range).
- Gossip, Phi Accrual failure detection, hinted handoff, read repair, Merkle Tree anti-entropy.
- LSM Tree write path, compaction, Bloom Filters and read amplification.

## Completion criteria

Without the documents, you can:

- Estimate node count, storage and per-node QPS from the assumptions in five minutes.
- Draw the ring, place a key and its three replicas, and show what moves when a node joins.
- Trace one `QUORUM` write and one `QUORUM` read, including a slow replica.
- Explain why $R+W>N$ gives overlap and name two situations where a reader still sees old data.
- Compare Vector Clock siblings with LWW using one concrete lost-update example.
- Explain hinted handoff, read repair and anti-entropy, and which failure each covers.
- Explain why an LSM engine suits this workload and what compaction costs.
- State where the design stops and what would reopen it.

## Links

- [Replication, Quorum and conflict handling](../../../02-core-concepts/03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md)
- [CAP, partition and PACELC](../../../02-core-concepts/03-cap-and-consistency-model/02-cap-partition-and-pacelc.md)
- [Shard key and routing strategy](../../../02-core-concepts/08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md)
- [Event ordering and logical clocks](../../../02-core-concepts/10-time-ordering-and-unique-id/02-event-ordering-and-logical-clock.md)
- [Distributed Cache case](../03-distributed-cache/) for the volatile sibling of this design.

For a worked failure analysis, see the [design review](REVIEW.md).
