# Optional: LSM storage engine

Start with the [per-node write path](../01-key-value-store-the-main-line-of-progressive-design.md#9-pressure-random-writes-on-disk--lsm-storage-engine). Then trace the same key through flush, lookup and compaction.

## 1. Write path and durability

1. Append the record `(key, version, value | tombstone)` to the commit log.
2. Insert into the memtable (a skip list or balanced tree, sorted by key).
3. Wait for the commit log to reach durable storage before acknowledging under the [write contract](../README.md#core-invariants).

| Flush policy | Acknowledgment | Trade-off |
|---|---|---|
| Per write | After its own flush | Each write waits for storage |
| Group commit | After a shared flush | Fewer flushes, extra batching delay |
| Periodic sync | Before the flush | Power loss may erase acknowledged writes |

Only the first two policies meet this case’s durability contract. Replication alone does not make unflushed writes durable, especially under correlated failures.

## 2. Flush and SSTables

When the memtable reaches a size threshold (e.g. 64 MB), it becomes immutable, a new memtable takes writes, and the old one is written sequentially as an SSTable: sorted data blocks (e.g. 4–64 KB), a sparse index of block start keys, a Bloom Filter, and metadata (min/max key, max timestamp). Reclaim a log segment only after every write it covers is in a durable, published table.

## 3. Read path

1. Check the current memtable, then immutable memtables awaiting flush.
2. For each candidate SSTable, skip the file if its Bloom filter rules out the key. Otherwise use the sparse index to locate the block, then search it in cache or on disk.
3. Reconcile versions and tombstones. Stop early only when metadata proves no other file can change the result. With vector clocks, preserve concurrent versions.

Bloom Filter sizing: about 10 bits per key gives ~1% false positives. For 1 billion keys × 3 replicas / 36 nodes ≈ 83 M keys per node, that is ~100 MB of filters per node, held in memory.

## 4. Compaction strategies

| Strategy | Read cost | Rewrite cost | Space cost | Good fit |
|---|---|---|---|---|
| Size-tiered | More overlapping files | Lower | Up to ~2× during merges | Heavy ingestion |
| Leveled | Fewer candidate files | Higher (~10× per level) | ~1.1× in steady state | Frequent point reads |
| Time-window | Depends on windows read | Low for ordered arrivals | Low | Expiring time series |

These are illustrative estimates, not limits. Space cost is relative to live data. The leveled estimates assume each level is about ten times the size of the previous one. Actual costs depend on overlap, update patterns and how much data compaction can discard.

- **Size-tiered** merges files of similar size. Reserve temporary space for both inputs and output.
- **Leveled** keeps key ranges disjoint within each compacted level. Overlapping updates may rewrite the same data repeatedly.
- **Time-window** groups writes by time. Drop a whole window only once every record is safe to expire. Late writes complicate cleanup.

Compaction is where the engine pays for fast writes: it competes for disk bandwidth with foreground I/O. Throttle it, but if it falls behind, SSTable count and read latency rise. That backlog is the most common cause of creeping p99 in LSM stores.

## 5. Tombstones and TTL

Compaction can drop a tombstone only when replica repair or rebuild has prevented resurrection, the grace period has passed and no older SSTable that might contain the shadowed value is left out of the merge. Workloads that delete heavily and then scan suffer from reading many tombstones; for point lookups this mostly costs space.

## 6. LSM vs B-Tree in one paragraph

A page-oriented B-tree can answer a point lookup with one tree descent; cache hits may avoid disk reads. Updates can dirty scattered pages. An LSM buffers writes and flushes sorted files sequentially, but reads may consult several files and compaction consumes background I/O. Compare tail latency under sustained writes and compaction, not just an empty-store benchmark.
