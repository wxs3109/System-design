# Choosing Asynchronous Boundaries for Feeds, Payments and Media

For each case, identify what must be durable when the API responds, what may finish later and how a user can tell the difference.

## News Feed: fan-out on write

Writing a feed entry for every follower before replying would make publication depend on the largest follower list and the slowest shard. Suppose readers can wait a few seconds, but the author needs immediate confirmation.

### Synchronous acceptance

```mermaid
sequenceDiagram
    participant C as Client
    participant P as Post API
    participant D as Database
    C->>P: Publish post
    P->>D: Save post and outbox row
    D-->>P: Committed
    P-->>C: Accepted with post ID
```

### Asynchronous distribution

The relay publishes `PostCreated` from the committed outbox. The coordinator divides the follower list into bounded batches.

```mermaid
flowchart LR
    E[Post events] --> C[Coordinator] --> Q[Batch queue] --> W[Workers] --> F[Feed items]
```

Each worker writes at most one `FeedItem` per recipient and post using `UNIQUE(user_id, post_id)`. Store `follow_id` separately so the [read path](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/04-home-page-reading-and-feeditem.md#why-store-the-follow-id) can reject entries from an earlier follow relationship.

- **Visibility:** merge the author's own posts into their read path for read-your-writes. Other readers get eventual consistency; measure p99 time from commit to visibility against the freshness target.
- **Duplicates:** use stable event and batch IDs so relay and coordinator retries do not multiply work indefinitely.
- **Ordering:** partition by post ID. Retain the deletion version so that a late edit cannot restore a deleted post.
- **Hotspots:** split a high-follower account's work into retryable batches or merge its posts at read time.
- **Backpressure:** reserve capacity for fresh posts and rate-limit historical replay.
- **Reconciliation:** compare feed items with authoritative posts and follow relationships. Repair missing and stale entries.

Compare [News Feed: Asynchronous Index Version](../../06-case-design/02-specific-application-system/03-news-feed/04-asynchronous-index-version-news-feed/README.md) and [News Feed: Write-time Distribution Version](../../06-case-design/02-specific-application-system/03-news-feed/05-fan-out-on-write-news-feed/README.md).

## Payment: defer receipts, not confirmation

The service may acknowledge a pending request, but it must not report a successful charge without confirmation. Persist a stable `payment_operation_id` before contacting the provider. If the call times out, record `UNKNOWN`, query the provider and retry only under the same supported idempotency key.

After confirmation, commit the payment state, ledger entry and event intent together. Publish a failure event only for a definitive failure.

```mermaid
flowchart TD
    D[Committed outbox] --> R[Relay] --> E[PaymentSucceeded]
    E --> N[Receipt]
    E --> P[Rewards]
    E --> A[Analytics]
```

Enforce one reward per payment and reward type. For email, use a provider-supported send key where possible. A local send log alone cannot resolve a crash after a successful send but before recording it. Set a receipt delivery SLO and make the payment status available independently on the order page.

## Image upload and processing

### When the media record exists

Upload bytes directly to object storage using a scoped upload URL. The completion endpoint verifies the object, its version and metadata. **Only then** does it create `Media(PENDING)` and a durable processing task in one database transaction. Repeating completion for the same upload returns the existing media ID.

```mermaid
stateDiagram-v2
    [*] --> PENDING: Upload verified and task recorded
    PENDING --> PROCESSING: Worker claims task
    PROCESSING --> READY: Checks and transforms passed
    PROCESSING --> REJECTED: Content rejected
    PROCESSING --> PENDING: Retry or expired claim
    PROCESSING --> FAILED: Retry budget exhausted
    FAILED --> PENDING: Approved replay
    READY --> [*]
    REJECTED --> [*]
```

### Make each step recoverable

- Deduplicate scans, metadata extraction and thumbnail generation by `(media_id, source_version, transform_type)`.
- Write outputs to temporary keys. Publish validated references and `READY` atomically only if the source version and worker claim are still current.
- Reconcile orphaned objects after a grace period. Reissue missing tasks for pending records. Fence an expired claim before returning its media record to `PENDING`.

### Choose a visibility policy

Wait for `READY` if the post must be complete. Otherwise show a placeholder with progress and a failure state, or keep the post private to its author until processing finishes. Never expose unapproved content through the placeholder.

## What an asynchronous design must explain

| Claim | Question to answer |
|---|---|
| A queue absorbs spikes | Can workers catch up, and how old is the oldest item? |
| Processing is faster | Did acceptance latency or completion time improve? |
| Delivery is exactly once | Which effects participate in the transaction? |
| Failed work is retried | Which errors are permanent or have unknown outcomes? |
| Timestamps preserve order | How are ties and clock skew handled? |
| Failures go to a dead-letter queue | Who repairs and replays them, and at what rate? |
| The view is eventually consistent | What do readers see while it is stale? |

## Copyable case design template

Use this worksheet in [Case Design](../../06-case-design/README.md):

```markdown
**Asynchronous work:** <name>

- Pressure: <why synchronous work misses the target>
- Tolerance: <delay, reordering, loss>
- Acceptance: <durable facts at response time>
- Message: <command or event, schema, stable ID>
- Transport: <queue, pub/sub, stream or workflow>
- Ordering: <partition key, version, hotspots>
- Publication: <task table, outbox or CDC>
- Consumption: <commit, deduplication, acknowledgment>
- Recovery: <retry budget, replay, compensation>
- Capacity: <arrival rate, drain rate, backpressure>
- User experience: <status query and failure state>
- Monitoring: <lag, visibility delay, discrepancies>
- Rollback: <consumer rollout and restart position>
```

## Review questions

1. Which measurable requirement rules out synchronous execution?
2. What is durable when the API returns success?
3. Can a crash after commit lose the event?
4. What happens if the acknowledgment is lost after the effect commits?
5. Can an older event overwrite a newer state?
6. Can one poison message block the partition?
7. After an hour offline, how quickly can workers catch up without overloading dependencies?
8. How can users distinguish pending, failed and retryable work?
9. How will reconciliation detect silent omissions?
10. When was the last successful rebuild from authoritative data?
