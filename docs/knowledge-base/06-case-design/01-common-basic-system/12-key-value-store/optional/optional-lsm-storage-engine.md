# Optional: LSM storage engine

Read only after the main line. This file explains the per-node engine deeply enough to answer "how does a single node store data" follow-ups; it does not change the distributed design.

## 1. Write path and durability

1. Append the record `(key, version, value | tombstone)` to the commit log.
2. Insert into the memtable (a skip list or balanced tree, sorted by key).
3. Acknowledge to the coordinator.

Durability depends on when the log is fsynced:

| Mode | Behaviour | Risk |
|---|---|---|
| fsync per write | Strongest | Each write pays a disk flush (~0.1–1 ms on NVMe) |
| Group commit (batch every 1–10 ms) | Acks wait until their batch is fsynced; adds up to one batch window of latency | No acknowledged write is lost; only un-acked writes in the open batch |
| Periodic (e.g. every 10 s; Cassandra's default) | Ack before fsync | Up to 10 s of **acknowledged** writes lost per node; acceptable only because other replicas hold the data |

With $W=2$ and periodic sync, losing an acknowledged write needs two replicas to lose power (not just crash the process; the OS page cache survives a process crash) inside the same sync window: rare, but correlated within one rack, which is another reason replicas sit on different racks. With group commit or fsync per write, the README's durability assumption holds.

## 2. Flush and SSTables

When the memtable reaches a size threshold (e.g. 64 MB), it becomes immutable, a new memtable takes writes, and the old one is written sequentially as an SSTable: sorted data blocks (e.g. 4–64 KB), a sparse index of block start keys, a Bloom Filter, and metadata (min/max key, max timestamp). After flush, the corresponding log segment can be deleted.

## 3. Read path

```text
memtable → immutable memtables → for each SSTable, newest first:
   Bloom Filter says "absent"?  skip
   sparse index → block → block cache or disk read → search block
stop at the first (newest) version found; under Vector Clocks, collect concurrent versions
```

Bloom Filter sizing: about 10 bits per key gives ~1% false positives. For 1 billion keys × 3 replicas / 36 nodes ≈ 83 M keys per node, that is ~100 MB of filters per node, held in memory.

## 4. Compaction strategies

| Strategy | How | Read amp | Write amp | Space amp | Fits |
|---|---|---|---|---|---|
| Size-tiered | Merge several similar-size SSTables into a bigger one | Higher (many overlapping files) | Lower | Up to ~2× during merges | Write-heavy, few reads of old data |
| Leveled | Each level ~10× the previous; within a level key ranges do not overlap | Low (≈ one file per level) | Higher (~10× per level) | ~1.1× | Read-heavy, update-heavy |
| Time-window | Compact within time buckets; drop whole buckets on TTL | Low for recent data | Low | Low | Time series with TTL |

Compaction is where the engine pays for fast writes: it competes for disk bandwidth with foreground I/O. Throttle it, but if it falls behind, SSTable count and read latency rise. That backlog is the most common cause of creeping p99 in LSM stores.

## 5. Tombstones and TTL

Compaction can drop a tombstone only when (a) the grace period has passed and (b) no older SSTable that might contain the shadowed value is left out of the merge. Workloads that delete heavily and then scan suffer from reading many tombstones; for point lookups this mostly costs space.

## 6. LSM vs B-Tree in one paragraph

A B-Tree updates pages in place: one random read and write per update, predictable reads (one tree descent), little background work. An LSM appends and merges later: sequential writes and better compression, but reads may check several files and compaction adds background I/O. Choose LSM (RocksDB, LevelDB, Cassandra, ScyllaDB) for write-heavy small records; B-Tree (InnoDB, WiredTiger, LMDB) for read-heavy with in-place updates.

Back to the [main line](../01-key-value-store-the-main-line-of-progressive-design.md#9-pressure-random-writes-on-disk--lsm-storage-engine).
