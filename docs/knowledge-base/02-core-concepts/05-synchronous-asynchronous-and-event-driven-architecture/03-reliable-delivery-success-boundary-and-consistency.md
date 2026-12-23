# Reliable Delivery: Acceptance, Outbox and Idempotent Consumption

A broker can acknowledge a message without knowing whether a post exists or a timeline was updated. At every boundary, **the operation can succeed while the acknowledgment is lost**.

## Three meanings of success

1. **Accepted:** the post and the intent to publish its event are durable.
2. **Processed:** a consumer has updated the timeline.
3. **Visible:** eligible readers can retrieve the post from their feeds.

Report acceptance in the API response. Measure processing lag and time to visibility separately. A fast response does not prove that anyone can read the post yet.

## Why independent writes can lose events

Writing the database first leaves a crash window:

```mermaid
sequenceDiagram
    participant API
    participant DB
    participant Broker
    API->>DB: Save post
    DB-->>API: Committed
    Note over API: Process crashes
    API--xBroker: PostCreated never sent
```

Publishing first reverses the problem: consumers can act on a post whose database transaction later rolls back. Retrying an ambiguous write can also create duplicates.

## Transactional Outbox

Commit the post and an outbox row with a stable event ID in **one local transaction**. A relay publishes committed events independently of the response.

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant DB
    participant Relay
    participant Broker
    Client->>API: Create post
    API->>DB: Save post and outbox row
    DB-->>API: Committed
    API-->>Client: Post accepted with ID
    Relay->>DB: Read pending events
    DB-->>Relay: PostCreated
    Relay->>Broker: Publish event
    Broker-->>Relay: Acknowledge
    Relay->>DB: Mark published
```

If the relay crashes after publication but before recording progress, it publishes again. The outbox provides atomicity for the post and publication intent, **not** exactly-once delivery. Consumers still need to be idempotent.

- **Polling:** index pending rows, claim bounded batches and clean up published rows.
- **Change data capture (CDC):** follow the commit log, persist offsets and plan for schema changes and log retention.
- **Notifications:** use a wake-up signal to reduce polling latency. Keep a durable recovery path for missed signals.

A broker can buffer work and maintain independent subscriptions. A small system with one work queue may instead claim tasks directly from a database table.

## Commit the effect before acknowledging delivery

A worker may commit and then crash before acknowledging the message. On redelivery, check the insertion result, not just whether the statement succeeded. This SQL example uses named parameters and requires non-null unique keys on `(consumer, event_id)` and `(author_id, post_id)` and a dialect supporting `ON CONFLICT`, `RETURNING` and data-modifying common table expressions.

```sql
BEGIN;
WITH claimed AS (
    INSERT INTO processed_events (consumer, event_id)
    VALUES ('timeline-worker', :event_id)
    ON CONFLICT (consumer, event_id) DO NOTHING
    RETURNING event_id
)
INSERT INTO author_timeline (author_id, post_id, rank_time)
SELECT :author_id, :post_id, :rank_time FROM claimed
ON CONFLICT (author_id, post_id) DO NOTHING;
COMMIT;
```

A duplicate returns no row from `claimed`, so the timeline insert has no input. A failed transaction rolls back both writes. Acknowledge only after a confirmed commit. If the commit outcome is unknown, retry with the same event ID. For external effects, use a [stable operation key and reconciliation](../06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md#external-side-effects).

## Delivery guarantees and their limits

| Guarantee | Behavior | Consequence |
|---|---|---|
| At most once | No redelivery after an attempt | A crash may lose a sample. |
| At least once | Retry unacknowledged deliveries within the recovery contract | A consumer can receive duplicates. |
| Exactly once within a transaction boundary | Commit input progress and output together | Effects outside that transaction are not covered. |

Committing stream offsets with output records cannot also guarantee that a separate email provider sends just one receipt. Aim for **at-least-once delivery and an idempotent business effect**.

## Choosing an idempotency mechanism

- Enforce a business key such as `UNIQUE (author_id, post_id)` to prevent duplicate relationships.
- Use `UNIQUE (consumer, event_id)` to protect an incremental update from replay.
- For complete snapshots, accept only newer versions. For deltas, detect and recover missing versions.
- Guard state transitions. A repeated payment confirmation must not debit the account again.
- Reuse a stable operation ID when the external provider supports idempotency.

If replay is possible after 30 days but deduplication records expire after seven, old events can take effect twice. Prefer durable business constraints when the replay horizon is unbounded.

## Schema evolution and compatibility

Old consumers can see new messages during rollout. New consumers can see old messages during replay.

- Add optional fields with explicit defaults. Ignore unknown optional fields and reject missing required fields clearly.
- Do not reinterpret units or field meanings. Version incompatible changes explicitly.
- Check active consumers and retained history before removing fields. Test both directions of compatibility.

Reading the producer's internal tables to fill missing fields adds a runtime dependency and may return today's state rather than the state at publication.

## Reconciliation catches silent omissions

A faulty filter or skipped offset can omit work without generating a retry or dead-letter entry. Compare the derived view with the source of truth at a common watermark:

1. Compare counts, high-water marks or checksums by partition.
2. Sample records and compare their meaning, not just the totals.
3. Issue rate-limited, idempotent repairs.
4. For a full rebuild, load a consistent snapshot and apply subsequent changes from its watermark.

Rehearse a rebuild into a separate index and measure the impact on live traffic before relying on replay for recovery.
