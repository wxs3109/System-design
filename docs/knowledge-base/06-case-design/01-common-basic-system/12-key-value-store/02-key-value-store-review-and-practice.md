# Key-Value Store: review and practice

This article adds no new knowledge. Read the [Progressive Design Mainline](01-key-value-store-the-main-line-of-progressive-design.md) first, then close it and answer from memory.

Use the same frame for every answer:

```text
pressure or failure → why the current design fails → minimal mechanism → guarantee → cost and boundary → a verification signal
```

## 1. A 45-minute interview walkthrough

| Minute | What to do | What to say (key sentences) |
|---|---|---|
| 0–5 | Clarify | "Point get/put on opaque values up to 10 KB? Do we need range scans or transactions? Is write availability more important than always reading the latest value?" Fix N=3, one region, 1 B keys, 300k reads/s, 100k writes/s, p99 < 10 ms. |
| 5–9 | Estimate | 1.1 TB logical, ~5 TB raw; 1.2 M replica ops/s → ~24 nodes, ~36 with rack-loss headroom. "Throughput, not storage, sets the node count." |
| 9–12 | API | `get` returns value(s) + context; `put` takes context; timeouts are Unknown Outcome; consistency level per request. |
| 12–15 | Single node | Hash map + append log; why it fails (memory, QPS, single failure). |
| 15–21 | Partitioning | Modulo reshuffles ~97%; consistent hashing with vnodes moves ~1/S; mention fixed partitions and range partitioning as alternatives. |
| 21–28 | Replication + quorum | Preference list of 3 distinct nodes on distinct racks; W=2, R=2; draw the write sequence; R+W>N overlap; list what it does not promise. |
| 28–33 | Conflicts | LWW vs Vector Clocks with the cart example; tombstones and grace period. Offer Raft-per-range if linearizability is required. |
| 33–39 | Failures | Gossip + Phi Accrual; sloppy quorum + hinted handoff; read repair; Merkle anti-entropy; permanent node loss. |
| 39–44 | Storage engine | Commit log → memtable → SSTables, Bloom Filters, compaction, LSM vs B-Tree. |
| 44–45 | Wrap up | Failure table, hot keys, what is parked (multi-region, transactions, indexes). |

If the interviewer pushes on one area, drop the storage engine to two sentences; it is the most detachable part.

## 2. Likely follow-up questions with model answers

**Q1. With R=2, W=2, N=3, can a client still read an old value?**
Yes. Sloppy quorum may have stored the write on stand-ins outside the preference list; a write that timed out after reaching one replica is not rolled back; reads concurrent with a write can see new then old; LWW with clock skew can pick the older write; and during a membership change, old and new replica sets may not overlap. Quorum gives overlap of acknowledged writes on a stable replica set, not linearizability.

**Q2. How would you make reads linearizable?**
Either switch to a leader per range with Raft (leader-lease reads or read-index), or, in the leaderless model, combine strict quorum with synchronous read repair before returning (ABD-style) and forbid sloppy quorum — which still does not give linearizable compare-and-set. For CAS, use consensus (Cassandra's lightweight transactions use Paxos for exactly this).

**Q3. What happens when a node is added?**
It takes new tokens; for each token it becomes a replica for the adjacent range and streams that data from current owners while they keep serving. Writes during the stream go to both the old and new replica sets until the handover completes. About $1/S$ of data moves, spread over many donors because of vnodes.

**Q4. Why virtual nodes and not one token per node?**
One token gives uneven range sizes and, when a node leaves, dumps its whole load on one neighbor. Hundreds of tokens per node even out the load, let a joining or rebuilding node exchange data with many peers in parallel, and let bigger machines take more tokens. Cost: more ranges to track and repair.

**Q5. A node was down for 6 hours; hints expired after 3. What now?**
The node rejoins and serves stale data for keys it missed. Reads at `QUORUM` still return the newest version and read-repair it; anti-entropy with Merkle Trees on its ranges then fixes the rest. Operators run a repair on rejoin rather than wait for the background schedule.

**Q6. Why is a timed-out write not simply retried as a new write?**
Because the original may have succeeded on some replicas. The retry carries the same context, so it is a versioned overwrite of the same value and produces the same end state. Non-idempotent operations (increment) are excluded from the contract for exactly this reason.

**Q7. How do you detect failures without false positives during GC pauses?**
Heartbeats via gossip, judged by a Phi Accrual detector that learns each peer's inter-arrival distribution. A suspected node is only routed around; data is not moved until an operator or controller decides the node is permanently gone.

**Q8. Read latency degrades during the day. What do you check?**
SSTables per read (compaction backlog), Bloom Filter false-positive rate, block cache hit rate, tombstone count scanned per read, one slow replica (does speculative retry help?), and hot keys on a few nodes.

**Q9. Why does deleting data not free space immediately?**
A delete is a tombstone; space is reclaimed only after compaction drops both the tombstone and the shadowed values once the grace period has passed.

**Q10. How do you store 1 MB values?**
Not in this store's hot path: large values blow up compaction and network fan-out. Store the blob in object storage and keep a pointer and metadata here (see [Object Storage](../05-object-storage/)).

## 3. Common mistakes

- Saying "R+W>N, therefore strongly consistent" without the caveats.
- Using modulo hashing, or consistent hashing without vnodes, and not quantifying data movement.
- Placing replicas on vnodes of the same physical node or the same rack.
- Choosing LWW without stating that concurrent writes are lost.
- Treating gossip suspicion as a reason to re-replicate data immediately.
- Deleting by removing keys instead of tombstones, then resurrecting data.
- Ignoring Unknown Outcome after timeouts.
- Spending ten minutes on SSTable formats while partitioning and quorum are still vague.
- Adding a central metadata master to the request path "for simplicity" and creating a single point of failure.

## 4. Variations of the problem

| Variation | What changes |
|---|---|
| "Design a key-value store that must be strongly consistent" (etcd-like config store) | Raft per range or one Raft group; small data; leader reads; no siblings; writes unavailable on the minority side |
| "Design Redis-like cache, data may be lost" | In-memory, async replication, eviction instead of compaction; see [Distributed Cache](../03-distributed-cache/) |
| "Support range scans by key prefix" | Range partitioning with split/merge and a metadata service; sorted engine already supports ordered iteration |
| "Multi-region active-active" | Per-region quorum (LOCAL_QUORUM), async cross-region replication, conflict policy matters more; see [Parking Lot](PARKING-LOT.md) |
| "Values are counters" | CRDT counters or a leader per key; plain overwrites cannot merge increments |
| "Very large dataset, cold data" | Tiered storage: cold SSTables on object storage, local cache |

## 5. Self-check questions

1. Compute node count from the NFRs and name the dominant resource.
2. Draw a ring with three nodes and vnodes; place a key and its replicas; add a fourth node and shade what moves.
3. Give a concrete sequence where W=2, R=2 returns a stale value.
4. Write the Vector Clocks of two concurrent writes and their merge.
5. Which repair mechanism covers: a 5-minute outage, a hot key that was missed, a replaced disk?
6. Why must the tombstone grace period exceed the repair interval?
7. Trace a `get` through memtable, Bloom Filters and SSTables; what makes it slow?
8. When would you pick Raft per range instead, and what availability do you lose?
9. Explain why waiting for 2 of 3 replicas improves p99.
10. Name three things you deliberately did not design and what would make you add them.

Passing standard: you can rebuild the architecture map from the single-node design in under 10 minutes, state invariants 1–7 from the README, and answer at least 7 of 10 questions without notes.
