# News Feed architecture: components and data ownership

## Architecture and ownership

```mermaid
flowchart TD
    G["Authenticated requests"] --> P["Post service"]
    G --> F["Follow service"]
    G --> Q["Feed query"]
    P --> K["Idempotency store by author ID"]
    P --> E["Post store and outbox relay"]
    F --> H["Follow store and outbox relay"]
    H --> I["Following and Followers indexes"]
    E --> T["Timeline worker"]
    E -->|WRITE only| J["Fan-out coordinator"]
    I --> J
    J --> W["Batch workers"]
    W --> D["FeedItems"]
    T --> A["Author timelines"]
    Q -->|WRITE candidates| D
    Q -->|READ candidates| A
```

The query service validates candidates against current Post and Follow state. The two post consumers run independently. [Editable request flows](assets/flows/README.md)

[Open the full Draw.io overview](assets/news-feed-large-architecture.drawio)

The figure includes four pages: component overview, writing and asynchronous distribution, home page reading path, fault recovery and Reconciliation.

## 1. User roles

The same user can play different roles in different requests. Here we break it down by behavior to see the system path clearly.

| Role | Behavior | Portal API |
|---|---|---|
| Feed Reader | Open and page the homepage | `GET /feed` |
| Author | Post or delete | `POST /posts`, `DELETE /posts/{id}` |
| Follower | Follow or unfollow the author | `POST /follows/{id}`, `DELETE /follows/{id}` |
| Operator | View alarms, Replay DLQ, start Reconciliation | Internal operation and maintenance portal |

## 2. Synchronous services

Synchronous services handle client requests. Keep instances stateless and store durable state in the appropriate database.

### 1. API Gateway / Auth

Responsibilities:

- TLS termination, authentication, rate limiting and request routing;
- Get `current_user_id` from token;
- Pass request_id, trace_id and `Idempotency-Key`;
- News Feed business data is not saved.

Call downstream: Post Service, Follow Service, Feed Query Service.

### 2. Post Service

Operations:

- `POST /posts`;
- `DELETE /posts/{id}`.

Read:

- Author Mode Cache / Store, obtain the author's current `distribution_mode` and `mode_version`;
- Post Store for ownership checks;
- Idempotency Store (sharded by `author_id`) for the [idempotency reservation](../07-sharding-extension-news-feed/02-how-to-fragment-various-types-of-data.md#cross-shard-idempotence-and-unique-constraints) for retries.

Write:

- Idempotency Store: reserve a `post_id` for `(author_id, idempotency_key)` before creating a post. Mark the reservation `COMMITTED` after the Post Store transaction succeeds;
- Post Store: commit the post and its outbox record in one local transaction.

Record `rank_time`, `distribution_mode` and `mode_version` at publication. A worker never chooses a new mode on retry.

### 3. Follow Service

Operations:

- Start a follow interval;
- End a follow interval;
- Query necessary relationship status.

Read:

- User Store, confirm that the target user exists;
- Follow Store to check if there is currently a valid relationship.

Write:

- Follow interval and the follower's next `follow_version` in the Follow Store;
- Follow Outbox in the same transaction as Follow.

Following creates a new `follow_id`. Unfollowing sets `unfollowed_at` without deleting the interval.

### 4. Feed Query Service

Handles `GET /feed`, which is the primary read path.

Read:

- Feed Head Cache / FeedItem Store: WRITE Post candidate;
- Following Cache / Following Index: current author and follow_id;
- Author Mode Cache: Which authors are in the READ mode range in the feed window;
- Author Timeline Cache/Store: READ Post candidate;
- Post Cache / Post Store: text and deletion status;
- Follow Store: Verify follow facts when the cache or index version is uncertain.

Internal processing:

1. Select candidates from two types of sources.
2. Merge candidates in descending `(rank_time, post_id)` order.
3. Deduplicate by `post_id`.
4. Filter deleted Posts and invalid follow_id.
5. Continue to select candidates until 20 items are returned or the scanning limit is reached.

Writing: usually no business facts are written, only access indicators are recorded, and the cache is Backfilled when a cache miss occurs.

### 5. Distribution Policy Service

This is an internal control plane and is not on the synchronous critical path for each feed request.

Responsibilities:

- Calculate the author mode based on the number of followers, posting frequency, active follower ratio and queue backlog;
- Maintain `WRITE / READ` current mode and mode history;
- Add `mode_version` when the mode changes;
- Post the AuthorModeChanged event to update the cache.

The Post Service reads the current mode when creating a Post. Feed Query Service reads author mode history in batches and determines which Author Timelines need to be pulled.

## 3. Asynchronous workers

### 1. Post Outbox Relay

Input: Unpublished Outbox records in the Post Store.

Output: PostEvents topic.

Events include PostCreated and PostDeleted. Relay allows repeated publishing, and consumers must be idempotent.

### 2. Follow Outbox Relay

Input: Unpublished Outbox records in the Follow Store.

Output: FollowEvents topic.

Events include FollowStarted and FollowEnded.

### 3. Author Timeline Worker

Consume PostEvents.

- PostCreated: idempotent writing to Author Timeline;
- PostDeleted: mark or remove Timeline item;
- Update persistence `timeline_version`;
- Post TimelineChanged.

Every post enters the author timeline. Feed reads pull only entries marked `distribution_mode = READ`.

### 4. Follow Index Worker

Consume FollowEvents.

- Update Following Index;
- Update Followers Index;
- Carry original `follow_id`;
- Advance the Following index's applied `follow_version` for that follower;
- Post FollowingChanged / FollowersChanged.

When the index write fails, it is rebuilt from the Follow Store. The two indexes cannot determine the facts of each other.

### 5. Fan-out Coordinator

Consume PostCreated:

- `distribution_mode = READ`: Does not create FeedItem job;
- `distribution_mode = WRITE`: Read Followers Index in pages and create Fan-out Job.

The Coordinator will verify `followed_at <= rank_time` to avoid adding users who followed after publishing to the task.

It splits into batches by target FeedItem shard and puts the batches into the FanoutBatch Queue.

### 6. Fan-out Worker Pool

Consume FanoutBatch Queue.

Only write one target FeedItem shard per batch:

- Write to `user_id`, `post_id`, `author_id`, `follow_id`, `rank_time`, `inserted_at` and `mode_version`;
- Use `(user_id, post_id)` as the idempotency key for FeedItem writes;
- Commit the candidate, the incremented `feed_version` and the `FeedChanged` outbox record together. A duplicate changes none of them;
- Record batch progress only after those writes are durable. Acknowledge the queue message last.

### 7. Cache Invalidation Worker

Consumes FeedChanged, TimelineChanged, FollowingChanged, PostDeleted and AuthorModeChanged.

Responsibilities:

- Update Version Cache;
- Delete the old Redis key, or write the new version value;
- Retry on failure;
- Long term failure goes to DLQ.

### 8. Cleanup Worker

Responsible for physical cleanup that does not affect immediate visibility:

- Delete the old FeedItem and Timeline item corresponding to the deleted Post;
- Clean up the old FeedItem corresponding to the ended follow_id;
- Clean up FeedItems that have exceeded the retention period;
- Clean up expired Outbox, Job and tombstone.

A cleanup failure must not restore deleted posts or ended follow intervals. Validate both when serving the feed.

### 9. Reconciliation Worker

Perform Reconciliation on a regular basis or by incident scope:

- Post → Author Timeline;
- Follow → Following / Followers;
- WRITE Post + currently valid Follow → FeedItem;
- Persistent Version → Cache Version.

Reconciliation must be rate-limited, idempotent, and executed according to time windows or shards.

### 10. DLQ Replay Worker

Started by the Operator after root cause remediation.

Replay at a bounded rate using the original event, job and batch IDs. Do not mint new IDs for retries. Reconcile the affected range after replay.

## 4. Messages and queues

### Why use both topics and queues?

- Topic is used for an event to be processed independently by multiple consumers, such as PostCreated driving Timeline and Fan-out at the same time.
- Task Queue is used for a job to be collected by a Worker in the Worker pool, such as a Fan-out batch.

| Name | Type | Producer | Consumer | Main content |
|---|---|---|---|---|
| PostEvents | Kafka/Pulsar topic | Post Outbox Relay | Timeline Worker, Fan-out Coordinator, Cleanup Worker | PostCreated, PostDeleted |
| FollowEvents | Kafka/Pulsar topic | Follow Outbox Relay | Follow Index Worker, Cleanup Worker | FollowStarted, FollowEnded |
| AuthorModeEvents | Kafka/Pulsar topic | Policy Service | Cache Invalidation Worker | AuthorModeChanged |
| FanoutBatch Queue | SQS/RabbitMQ/Kafka task topic | Fan-out Coordinator | Fan-out Worker Pool | A batch for a target shard |
| DerivedChangeEvents | topic | Timeline / Follow Index / Fan-out Worker | Cache Invalidation Worker | TimelineChanged, FollowingChanged, FeedChanged |
| Retry Queue | Delay Queue | Each Consumer | Original Consumer | Temporarily Failed Task |
| DLQ | DLQ | Retry System | Operator / Replay Worker | Tasks exceeding automatic retry budget |

A single messaging platform may support both patterns. Independent event consumers each need a copy; competing workers share batches, which can still be redelivered.

## 5. Authoritative stores

Factual data requires correctness, idempotent constraints, and outbox atomic commits. The reference implementation prefers distributed SQL such as Google Spanner, CockroachDB, or routed MySQL/PostgreSQL shards.

| Database | Type | Primary Key / Sharding Key | Primary Data | Why |
|---|---|---|---|---|
| User Store | Distributed SQL or sharded relational database | `user_id` | Basic user information | Unique username and account transactions |
| Post Store | Distributed SQL | `post_id` | Post, deletion status, distribution mode, Post Outbox | Commit the post and outbox record together under the reserved `post_id` |
| Idempotency Store | Strongly consistent KV or distributed SQL | `author_id` | `(author_id, idempotency_key)` maps to `post_id`, request hash and status | Enforce one reservation per key across Post shards |
| Follow Store | Distributed SQL | `follower_id` | Follow intervals, `follow_version` and outbox | Commit follow and unfollow events with the relationship change |
| Mode Store | Strongly Consistent KV or Distributed SQL | `author_id`, `mode_version` | Current mode and Mode History | Post creation requires a certain version |

### Post record

| Field | Example |
|---|---|
| post_id | post-123 |
| author_id | Alice |
| content | Hello |
| rank_time | 10:00 |
| distribution_mode | WRITE |
| mode_version | 7 |
| deleted_at | null |

### Follow Fact Record

| Field | Example |
|---|---|
| follow_id | F2 |
| follower_id | Bob |
| followee_id | Alice |
| followed_at | 15:00 |
| unfollowed_at | null |

## 6. Derived indexes

Derived indexes emphasize high-throughput reading and writing by partition key and time sorting. The reference implementation uses Cassandra, ScyllaDB or DynamoDB, because they can commit several rows of one partition together under a condition. Bigtable commits atomically only within one row, so it does not fit the FeedItem layout below.

| Database | Type | Partition key | Sort / clustering key | Value |
|---|---|---|---|---|
| Author Timeline Store | Wide Column/KV | `author_id` | `rank_time DESC, post_id DESC` | mode, mode_version |
| FeedItem Store | Wide column/KV | `user_id` | `rank_time DESC, post_id DESC` | author_id, follow_id, inserted_at, mode_version |
| Following Index | Wide Column/KV | `follower_id` | `followee_id` | follow_id, followed_at |
| Followers Index | Wide-column or key-value store | `followee_id` and bucket for large lists | `follower_id` | follow_id, followed_at |
| Fan-out Job Store | Distributed SQL or persistent KV | `job_id` | `batch_id` | Target shards, status, retries |

### Where to put the persistent version?

Version metadata should be placed in the same logical partition as the corresponding derived data and updated atomically whenever possible:

| Version | Location |
|---|---|
| `feed_version(Bob)` | Bob’s FeedItem partition metadata |
| `timeline_version(Alice)` | Alice's Author Timeline partition metadata |
| `follow_version(Bob)` | Bob's Follow Store partition; the Following index tracks the version it has applied |
| `post_version(post-123)` | Post Store |

For FeedItem the atomic update is required, so one user's partition (`user_id`) holds three kinds of rows:

| Row | Content |
|---|---|
| Version | `feed_version` |
| Candidate, one per FeedItem | The FeedItem fields, sorted by `rank_time, post_id` |
| Event, one per version | The `FeedChanged` outbox record; the relay reads it from the store's change stream, and it expires by TTL |

The worker commits the new candidate, the next `feed_version` and the event in one conditional write: a lightweight-transaction batch in Cassandra or ScyllaDB, a transaction in DynamoDB. The condition is that the candidate does not exist and `feed_version` has not changed since it was read. A retry finds the candidate and changes nothing. This costs more than a plain write.

A time bucket in the partition key would put candidates and `feed_version` in different partitions. It is not needed here: with 30-day retention, an average user has about 20 × 30 = 600 candidates, or about 40 KB. If a very large history is bucketed later, use a store that can commit across partitions, such as DynamoDB transactions or distributed SQL.

The Version Cache in Redis is just a fast copy of these persistent versions.

## 7. Cache

### Redis Cluster

| Key | Value |
|---|---|
| `post:post-123` | Post text, deleted, post_version |
| `feed:Bob:head` | Recent `(post_id, rank_time, follow_id)` entries and the head's `feed_version` |
| `following:Bob` | author_id, follow_id, followed_at, follow_version |
| `author:Alice:timeline` | Recent Timeline item, timeline_version |
| `mode:Alice` | Current mode and limited history window |

### Apply local cache

Only put extremely hot, small, short TTL data such as Author Mode, Post tombstone, and routing information.

Local cache invalidation is more difficult to synchronize than Redis, so it cannot be used to independently determine the visibility after deletion or unfollowing.

## 8. Observability storage

| Data | Recommended Types | Examples |
|---|---|---|
| Metrics | Time series database | Prometheus, Mimir, Azure Monitor |
| Logs | Log index + object storage | Elasticsearch/OpenSearch, Loki |
| Traces | Trace Store | Tempo, Jaeger, Application Insights |
| Long-term auditing and incident data | Object storage | S3, Azure Blob, GCS |

Business databases should not be responsible for high-cardinality Log and Trace queries.

## 9. Component dependency matrix

| Component | Read | Write/Publish |
|---|---|---|
| Post Service | Mode Cache, Post Store, Idempotency Store | Idempotency Store, Post Store + Post Outbox |
| Follow Service | User Store, Follow Store | Follow Store + Follow Outbox |
| Feed Query Service | Redis, FeedItem, Following, Mode, Timeline, Post, Follow if necessary | Cache Backfill, Metrics |
| Timeline Worker | PostEvents | Author Timeline, timeline_version, TimelineChanged |
| Follow Index Worker | FollowEvents, Follow Store | Following, Followers, follow_version |
| Fan-out Coordinator | PostEvents, Followers Index | Job Store, FanoutBatch Queue |
| Fan-out Worker | FanoutBatch Queue, Follow Store if necessary | FeedItem, Job status, feed_version, FeedChanged |
| Cache Invalidation Worker | DerivedChangeEvents | Redis, Version Cache |
| Reconciliation Worker | Fact Store and Derived Store | Missing derived data, repair tasks |

## 10. Core process list

### Publish a WRITE post

1. The gateway authenticates the caller. Post Service reserves or reuses a `post_id`, commits the post, its mode and the outbox record together, then marks the reservation committed and acknowledges the request.
2. The relay publishes `PostCreated`. Independently, the timeline worker updates the author timeline and the coordinator creates a durable fan-out job.
3. For each new FeedItem, workers commit the candidate, version increment and `FeedChanged` outbox record together before recording batch completion. The event invalidates cached feed heads.

### Publish a READ post

1. Use the same reservation and commit protocol with `distribution_mode = READ`.
2. The timeline worker updates the author timeline and publishes `TimelineChanged`. The coordinator skips fan-out. No FeedItem is required.

### Read a feed

1. Load current follows and author mode history for the retention window.
2. Merge WRITE candidates from feed heads with READ candidates from timelines. Deduplicate by post ID.
3. Fetch posts in batches and validate deletion status and current follow intervals before returning the page.

### Follow or unfollow

1. Commit the interval change, the follower's next `follow_version` and the follow outbox event together.
2. The follow index worker updates both directions using the original interval ID and relationship version. Invalidate affected caches.

### Delete a post

1. Mark the post deleted and commit a `PostDeleted` event to the outbox.
2. Reject the post during visibility checks. Publish a cache tombstone and clean up timeline and feed candidates asynchronously.

## Which data wins when copies disagree?

The Post and Follow stores are authoritative. Author timelines, follow indexes and FeedItems can be rebuilt. Redis accelerates reads but never establishes visibility. An outbox records work to publish; it is not evidence that consumers have finished.

[Back to the version guide](README.md)
