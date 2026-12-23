# Message queues, pub/sub and event streams

## Choose the delivery contract

An order service needs to dispatch one invoice job, notify several independent services and rebuild a search index after a bug. All three paths can be asynchronous, but they need different progress records.

| Need | Model | What advances? |
|---|---|---|
| One worker handles an invoice | [Work queue](../../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md) | Acknowledgment retires the job. A lost acknowledgment or expired lease can cause redelivery. |
| Inventory and analytics each receive an update | Pub/sub | Each subscription acknowledges independently. An analytics backlog should not block inventory. |
| Rebuild an index from past events | [Partitioned log](../../../04-Infrastructure-Components/07-event-streaming-platforms/README.md) | Each group commits a position per partition. Retention, not a read, removes old data. |

Design the third path for one region. Aim for a producer acknowledgment within 50 ms at P99 and delivery within one second at P99 without backlog. Retain seven days of records, tolerate one zone failure after acknowledgment and restore consumer assignments within 30 seconds of a membership change. These are design targets, not product guarantees. Priorities, global order and cross-topic transactions are out of scope.

## Start with one partition

A producer appends a batch to one broker. The broker assigns increasing offsets and writes sequentially to a segment file. A sparse index maps offsets to approximate byte positions. To fetch from an offset, seek to the nearest earlier index entry and scan forward. Roll to a new segment at a size or age limit; expire a closed segment only when its newest record has passed retention.

If an index rebuild needs only the latest state per key, use **log compaction** instead of keeping every change. Keep at least the latest record per key and retain delete markers long enough for consumers to observe deletions. Compaction does not preserve full history. For the seven-day replay contract here, retain all events for those seven days.

A local flush survives a process restart but not loss of the disk. Waiting for every consumer before accepting a write would instead make the slowest consumer part of the write path. Separate **durable append** from **consumer progress**.

## Size the log and split the load

Suppose the peak persists for a week. Use decimal units and ignore compression:

- **Ingress:** 1 million events/s at 1 KB each is 1 GB/s.
- **One raw copy:** 604,800 seconds at 1 GB/s is 604.8 TB (about 605 TB).
- **Three replicas:** 1,814.4 TB of payload. Allowing an illustrative 5% for indexes and metadata gives 1,905.12 TB. To leave 20% of provisioned disk free, divide by 0.8: about **2.38 PB**. Measure segment slack and rebuild space before committing to that budget.
- **Network:** two follower copies add 2 GB/s; each full-rate reader group adds another 1 GB/s. With three groups that is 6 GB/s across these transfers, counting each transfer once, before retries and catch-up.

If a partition sustains 20 MB/s of input under this replication and read load, throughput alone needs at least 50 partitions. If one consumer can process 10,000 events/s, a group needs at least 100 workers and thus at least 100 partitions for one active owner per partition. Add headroom for skew and failure; more partitions also increase metadata and reassignment work.

Route by order ID for per-order append order. A hot order still has one serialization point. Before moving a key to a new partition, pause its writes, fence the old route, drain through a cutover offset and switch the mapping version. Simply changing the hash modulus can put later events on a faster path than earlier ones.

## Replicate before acknowledging

Use three replicas per partition in three zones. The control plane records placement and leader epochs. The data plane uses majority consensus: a leader can commit only under the current epoch, and elections preserve the committed prefix.

```mermaid
flowchart TB
    Admin --> Meta["Control plane: topics and placement"]
    Meta -.->|epoch| L["Partition leader"]
    Meta -.->|routing| P["Producer"]
    P -->|append| L
    L --> F1["Follower B"]
    L --> F2["Follower C"]
    L -->|committed records| C["Consumer group"]
    C -->|join and commit| G["Group coordinator"]
    G --> O[("Replicated offsets")]
```

1. `CreateTopic` validates tenant access, quota, partition count, replication and retention. Repeat the same creation request safely; reject conflicting settings for an existing name.
2. `Produce` sends the partition, producer ID, epoch, sequence and payload. The leader appends and replicates the batch. Acknowledge only after a durable majority commits it. Replicate the per-partition deduplication state with the log.
3. If the reply is lost, retry the same sequence with the same payload. Within the deduplication window return the original offset; reject stale epochs and sequence gaps. Outside that window reconcile by event ID rather than assuming the write failed.
4. On leader loss, elect an eligible replica in a higher epoch. Fence stale writers and repair divergent uncommitted tails before reuse. Clients refresh routing on a stale-leader error. Without a majority, reject writes rather than acknowledge a weaker guarantee.

During a control-plane outage, existing leaders may serve while their authority, cached policies and replication quorums remain valid. Suspend placement changes and any election requiring unavailable metadata. An expired grant is not permission to keep writing.

## Track progress without losing work

`JoinGroup` assigns each partition to one member per generation. Members heartbeat; after a timeout the coordinator revokes ownership, advances the generation and reassigns partitions. `Fetch` reads committed records. `CommitOffset` checks membership, generation and assignment before advancing durable progress. A stale commit fails, but that check cannot cancel a side effect already in flight.

### Four positions in one partition

Suppose the leader of partition 2 holds records 0–109. Use **exclusive** positions throughout: each number is the next offset, not the last record included. Assume no transactions or gaps.

| Position | Value | What it means |
|---|---|---|
| Log end offset | 110 | The leader will append the next record at 110. |
| High watermark | 106 | Replication has made records through 105 readable. Records 106–109 are not yet safe to expose. |
| Consumer fetch position | 104 | This consumer has fetched through 103. Its next fetch can return 104 and 105. |
| Committed offset | 101 | The group has durably saved progress through 100. A replacement resumes at 101. |

If the consumer crashes after applying 101–103 but before committing 104, all three may run again. Committing 104 **before** applying them risks skipping them instead. Commit only the contiguous completed prefix and make repeated effects safe. Other groups have their own progress; a commit does not delete records.

For example, an indexer can record an event ID and update its document in one transaction. A replay then finds the ID and skips the duplicate update. For a remote effect, use a stable idempotency key supported by the receiver or reconcile uncertain outcomes. A broker acknowledgment alone cannot guarantee a single business effect.

## Handle stalled consumers and replay

- **Backlog:** compare arrival and drain rates. At 1 million events/s in and 1.2 million/s out, a backlog of 600 million takes 3,000 seconds to drain. If the sink is saturated, adding readers may make things worse. Limit producers by tenant and reserve disk for recovery.
- **Poison record:** retry with bounded backoff. If order is strict, pause that partition and alert. If skipping is allowed, durably quarantine the record with its source offset and event ID before advancing. Deduplicate repeated quarantine writes.
- **Replay:** pause the group and fence previous owners before an authorized `ResetOffset`. Resolve a timestamp to a retained offset per partition. If progress predates the oldest retained record, report the gap and restore from a snapshot or archive. Never silently resume at the newest offset.

## Verify the boundaries

| Test | Expected evidence |
|---|---|
| Lose a zone immediately after a producer acknowledgment | The newly elected leader contains the acknowledged record. |
| Lose the reply after commit | Retrying the same producer sequence returns the original offset within the deduplication window. |
| Crash after indexing but before committing progress | The replacement rereads the event; the document changes only once. |
| Resume a revoked member | The old generation cannot advance group progress. |
| Stall one group beyond retention | Its gap is visible; independent groups keep advancing. |

Track acknowledgment latency, replica lag, oldest unread record age, rebalance time and free disk in [Metrics Monitoring](../10-metrics-monitoring/README.md). Use [Object Storage](../05-object-storage/README.md) for large payloads, [Rate Limiting](../04-rate-limiter/README.md) for ingress budgets and a [Job Scheduler](../06-job-scheduler/README.md) for timed execution.

## Interview practice

Explain why replaying an order event is different from retrying an invoice job. Then walk through a lost producer reply and a lost consumer commit. In each case, name the durable state, the retry identity and the point where the broker's guarantee ends.
