# Reliable post distribution

## Why does asynchronous writing cause errors?

After Alice publishes a Post, the system must at least complete:

1. Commit the post and its outbox record together.
2. Publish `PostCreated` from the outbox.
3. Deliver it independently to the timeline worker and fan-out coordinator. The former indexes every post; the latter distributes only WRITE posts.

These operations span databases, queues, and workers, and there is no global transaction covering all components. Any step may crash between "actual success" and "confirmed success".

So it will appear:

- Missing Write: Post exists, but Timeline or part of FeedItem is missing.
- Repeated writing: The message is redelivered and the Worker performs the same task again.
- Delayed Write: The task is still in the queue, but processing is lagging behind.

## Post and Outbox atomic commit

Post Service first reserves or reuses the `post_id` in the Idempotency Store. On the target Post shard, it commits two records in one local transaction:

- Post;
- PostCreated Outbox event.

After the commit, Post Service marks the reservation `COMMITTED`. If it crashes between these steps, a retry checks the reserved `post_id` and completes the reservation without creating another post. The relay publishes the outbox event independently.

If the relay publishes before marking the event sent, a crash can cause redelivery. Consumers must be idempotent under at-least-once delivery.

## What does the PostCreated event require?

| Field | Purpose |
|---|---|
| `event_id` | Identify duplicate events |
| `post_id` | Post ID |
| `author_id` | Author ID |
| `rank_time` | Post publishing time and Feed sorting time |
| `distribution_mode` | `WRITE` or `READ` |
| `mode_version` | Distribution mode version at publication |

`distribution_mode` comes from Post, not the author's current status as requeried by the consumer.

## The first consumer: Author Timeline Worker

All Posts, whether WRITE or READ, must be written idempotently to the Author Timeline:

> unique(author_id, post_id)

In this way, the Author Timeline can support READ Post and can also be used as an index and recovery source for author posts.

If the Timeline Worker writes successfully but crashes before confirming the message, the message will be re-delivered; the unique key prevents a retry from creating a second timeline entry.

Author Timeline is a derived index. Reconciliation can scan Post and fill in missing items.

## The second consumer: Fan-out Coordinator

Coordinator first reads the mode recorded on Post:

- `READ`: Flag fan-out not applicable, no FeedItem job created.
- `WRITE`: Read Followers Index, create Fan-out Job and batch.

Each batch is saved:

- `job_id` and `batch_id`;
- `post_id`;
- target FeedItem shard;
- Each recipient’s `user_id` and corresponding `follow_id`;
- Batch status and number of attempts.

Create independent batches based on target shards. When a certain shard fails, only the relevant batch will be retried.

## FeedItem idempotent writing

The unique keys for FeedItem are:

> (user_id, post_id)

Writes include `follow_id`, `rank_time`, `inserted_at`, and `mode_version`.

For each batch, the worker proceeds in this order:

1. For each new candidate, write the FeedItem, advance `feed_version` and record `FeedChanged` in the outbox in one local transaction. All three are in the user's own partition ([layout](03-list-of-roles-components-and-data.md#where-to-put-the-persistent-version)). A duplicate neither advances the version nor creates another event.
2. Update batch progress only after the writes are durable.
3. Acknowledge the queue message last.

Writing first and then confirming may result in retries, but confirmed tasks will not be missed. Unique keys eliminate duplicate results.

## Handling a lagging Followers index

The Followers index can lag behind Follow. It may incorrectly include a former follower or omit a new one.

- Extra candidate: validate the current `follow_id` before returning it.
- Missing Write: Relationship index Reconciliation first repairs Followers; FeedItem Reconciliation then fills in the missing items.

The judgment conditions for FeedItem repair are:

- The post is undeleted, retained and in WRITE mode.
- The reader currently follows the author and `followed_at <= rank_time`.
- The candidate is missing or has the wrong interval ID. Repair it conditionally using the current `follow_id`.

Following again creates a new interval. Do not restore a candidate for a post published before that interval began.

## Retry and DLQ

Timeouts, rate limits, and temporary sharding failures use exponential backoff and add jitter. Permanent errors such as data format errors cannot be retried indefinitely.

Tasks that exceed the automatic retry budget enter DLQ and retain event_id, post_id, job_id, batch_id, target shard, error code, and number of attempts.

After repairing the root cause, use the original ID to do Rate-limited Replay. Because Timeline and FeedItem writes are idempotent, it is safe to replay the entire Batch.

## Three types of Reconciliation

| Reconciliation | Source of Truth | Restoration Goals |
|---|---|---|
| Timeline Reconciliation | Post | Missing Author Timeline item |
| Followers Reconciliation | Currently active Follow | Following / Followers Index |
| FeedItem Reconciliation | WRITE Post + currently valid Follow | FeedItem with missing or wrong follow_id |

Reconciliation is executed according to time windows, shards or abnormal tasks, and the entire database is scanned infrequently. Reconciliation writes must also be idempotent and rate-limited.

## Key takeaways

1. **Post and Outbox are committed together** to ensure that subsequent tasks are not lost.
2. **The timeline worker and coordinator consume independently.** All posts update the timeline; only WRITE posts generate jobs.
3. **Messages are allowed to be repeated, and the results must be idempotent**.
4. **Known failures rely on retrying, and silent omissions rely on Reconciliation**.

[Back to the version guide](README.md)
