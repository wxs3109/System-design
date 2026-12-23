# Observability and recovery

## A missing-post incident

Alice publishes a WRITE post at 10:00. The target is 99% of FeedItems visible within 10 seconds. At 10:02 some eligible followers still cannot see the post. Identify the affected shard, readers and follow intervals before replaying anything.

## Tracing independent consumers

```mermaid
flowchart TD
    C["Post and outbox commit"] --> E["Relay publishes PostCreated"]
    E --> T["Timeline worker: every post"]
    E --> J["Fan-out coordinator: WRITE only"]
    T --> A["Timeline persisted and version advanced"]
    A --> R["TimelineChanged: refresh READ candidates"]
    J --> B["Durable job and shard batches"]
    B --> F["Commit FeedItem, feed_version and FeedChanged outbox record"]
    F --> D["Record batch progress and acknowledge the batch"]
    F --> W["FeedChanged: refresh WRITE candidates"]
```

The timeline worker does not create the job. Check `timeline_version` and `TimelineChanged` independently of batch completion and `feed_version`. Neither signal proves that a reader can see the post: sample actual feed reads as well. Use metrics to detect lag, logs to explain failed attempts and traces to connect asynchronous work.

## User-visible metrics

### Home page request

- `GET /feed` success rate;
- P50, P95, P99 delays;
- Return the proportion of less than 20 items;
- The number of candidates to be scanned every 20 returned.

### Feed Freshness

Regular author:

> FeedItem visible time - Post rank_time

Celebrity Account:

> Author Timeline visible time - Post rank_time

Monitor P50, P95, and P99 respectively, and do not mix the WRITE and READ paths into an average value.

## Locating the delay

### Outbox

- The age of the oldest PENDING event;
- Release success and failure rates;
- Number of event categories such as PostCreated, PostDeleted, FollowChanged, etc.

Post has been committed but the event is PENDING for a long time, indicating that Relay is lagging behind.

### Queue

- consumer lag;
- The age of the oldest message;
- Quantity produced and consumed per second;
- Number of retry queues and DLQs.

The age of the oldest message is usually a better indicator of how long the user has been waiting than the total number of messages.

### Timeline Worker

- Timeline update delay and error rate;
- timeline_version backwardness;
- Reconciliation diff for missing Timeline item.

The freshness of READ Post is mainly determined by this path.

### Fan-out Worker

- Job completion rate of WRITE Post;
- Success, failure and retry batch numbers;
- FeedItem writes per second;
- P99 latency and error rate for each target shard.

## Structured log fields

| Field | Example |
|---|---|
| `trace_id` | trace-001 |
| `event_id` | event-789 |
| `post_id` | post-123 |
| `distribution_mode` | WRITE |
| `mode_version` | 7 |
| `job_id` | job-456 |
| `batch_id` | batch-17 |
| `target_shard` | feed-shard-8 |
| `attempt` | 3 |
| `error_code` | DB_TIMEOUT |

Just writing "database error" cannot determine the scope of impact. Stable IDs allow multiple retries of the same task to be correlated.

## Fan-out Job Progress

| Field | Example |
|---|---|
| `job_id` | job-456 |
| `post_id` | post-123 |
| `mode_version` | 7 |
| `expected_batches` | 100 |
| `succeeded_batches` | 93 |
| `failed_batches` | 7 |
| `status` | PARTIAL |

Each batch saves the target shard, follower user_id and follow_id range, status, number of attempts and recent errors.

If all failed batches point to feed-shard-8, only this shard will be processed and the other 93 successful batches will not be replayed.

## Stabilize the affected shard

1. Throttle deliveries to the failing shard. Keep unfinished batches durable and unacknowledged.
2. Back off retries with jitter. Reserve capacity for live traffic.
3. Restore capacity or fail over to a caught-up replica after fencing the old primary.
4. Check live error rates and latency before gradually increasing replay throughput. Pause if the shard starts falling behind again.

## Replay known failures

- **Timeline:** replay the original event using `event_id` and `post_id`. Enforce uniqueness on `(author_id, post_id)` and reject stale versions.
- **Fan-out:** retry only the seven failed batches in this example. Use the original IDs and enforce uniqueness on `(user_id, post_id)` even if a batch partially succeeded.
- **Follow indexes:** rebuild both directions from active Follow records, preserving the original `follow_id`.

## Targeted reconciliation

A successful replay cannot find a follower omitted from the original job. Compare the affected time window and shard against authoritative posts and follow intervals, not just the reverse index.

1. Select retained, undeleted WRITE posts.
2. Find current intervals with `unfollowed_at IS NULL` and `followed_at <= rank_time`.
3. Verify exactly one candidate per `(user_id, post_id)` carrying the matching `follow_id`. Repair missing or incorrect rows with version checks and a rate limit.
4. Check a sample of affected readers. Do not restore posts from ended intervals or from before a reader followed again.

## Cache recovery

- Feed Head is rebuilt from FeedItem Store with latest feed_version.
- The Author Timeline cache is rebuilt from the persistent Timeline.
- The Following cache is rebuilt from the Following index and verified with Follow Store if necessary.
- Post cache is rebuilt from Post Store.

After a Redis failure, limit Database Fallback concurrency and warm up the Hot Key first to prevent all application instances from overwhelming the database at the same time.

## Minimal dashboard

| Region | Indicator |
|---|---|
| User experience | Feed success rate, P95/P99, short page ratio |
| Freshness | WRITE FeedItem delay, READ Timeline delay |
| Pipeline | Outbox age, Queue lag, Worker throughput and error rate |
| Sharding | QPS per shard, P99, capacity, replication latency, hot key |
| Data Quality | Timeline, Followers, FeedItem Reconciliation Differences |
| Cache | Hit Ratio, Version Lag, Invalidation Event Age, Database Fallback QPS |

## Trace spans

| Span | Stage |
|---|---|
| CreatePost | Write Post and Outbox |
| PublishEvent | Relay publish event |
| UpdateTimeline | Update Author Timeline |
| CreateFanoutJob | Create a job for WRITE Post |
| ProcessBatch | Process a target shard batch |
| UpdateFeedVersion | Publish cached version of feed |

There is no need to create a span for each FeedItem. Use batch granularity and increase the sampling rate for errors and high-latency tasks.

## Verify recovery and close the incident

1. Confirm all 100 batches completed and the oldest queued task is again within budget.
2. Check WRITE and READ freshness separately, including the affected shard. Compare real reads with the expected candidates.
3. Verify that reconciliation found no unexplained gaps, duplicates or stale follow intervals. A drained queue alone is insufficient.
4. Record the impact window, root cause, mitigation and a regression test for the failed path.

[Back to the version guide](README.md)
