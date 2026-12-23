# FeedItem backfill, cutover and reliability

## Fan-out architecture

```mermaid
flowchart TD
    P["Commit post and outbox"] --> R["Relay PostCreated"]
    R --> T["Timeline worker"]
    R --> C["Fan-out coordinator"]
    F["Followers index"] --> C
    C --> J["Durable job and batches"]
    J --> Q["Batch queue"]
    Q --> W["Workers"]
    W --> I["FeedItem partitions"]
    W -->|Record progress| J
```

[Open editable Draw.io diagram](assets/post-fanout-write.drawio)

## Synchronous commit

Post Service continues to commit in a local transaction:

- Post;
- PostCreated Outbox records.

The acknowledgement boundary from [asynchronous indexing](../04-asynchronous-index-version-news-feed/02-outbox-events-and-derived-indexes.md#success-boundary) stays the same: a committed post and outbox record, not completed distribution.

## Asynchronous distribution

1. Outbox Relay publishes PostCreated to PostEvents.
2. Coordinator reads Followers (Alice) in pages and creates persistent Fan-out Job and batch.
3. The batch enters the Queue according to the target FeedItem partition.
4. Worker writes FeedItem idempotently to each follower.
5. Confirm the Queue message after persisting the batch progress.

## Backfilling retained posts

Reading only new events would leave the first page empty for many readers.

1. Choose a retention window, for example 30 days, and record snapshot and change-stream positions.
2. Scan undeleted posts and active follow intervals at the snapshot. Skip posts older than the start of the reader’s current interval.
3. Generate candidates with the qualifying `follow_id`. Apply concurrent changes and recheck visibility at read time.
4. Use the same unique `(user_id, post_id)` key in both live and backfill workers so their writes can overlap.
5. Compare sampled results with the old join by user partition at a common watermark.

## Canary Cutover

1. Shadow Read: JOIN is still returned online, and FeedItem results are compared in the background.
2. Internal accounts and 1% of users read FeedItem first, and fall back to the old JOIN if it fails.
3. Observe the missed post rate, duplication rate, short page rate, P99 and bounce rate.
4. Gradually expand to 100%, retaining the old path for a rollback window.
5. Stop the old JOIN only when the difference and SLO are met.

## Failure handling

| Risk | Impact | Mitigation |
|---|---|---|
| Relay crashes after publishing but before marking the event sent | Duplicate delivery | Deduplicate jobs by event ID |
| Worker crashes after a write but before acknowledgement | Batch runs again | Persist progress and retry idempotently |
| Duplicate candidate | A post appears twice | Enforce uniqueness on `(user_id, post_id)` |
| Temporary storage failure | Delayed feed | Retry with bounded exponential backoff and jitter |
| Invalid event format | A batch cannot complete | Quarantine it in a dead-letter queue with event and post IDs |
| Backfill skips a partition | Short history after cutover | Check partition coverage, checksums and shadow results |
| Queue loses an unfinished batch | Missing candidates | Scan durable jobs and requeue incomplete batches |
| Followers index omits an eligible reader | No task is created for that reader | Compare samples against the authoritative join and reconcile missing candidates |

A job scanner discovers unfinished work, not recipients missing from the job definition. See [targeted reconciliation](../08-resumable-production-version-news-feed/12-observability-and-recovery.md#targeted-reconciliation).

[Back to the version guide](README.md)
