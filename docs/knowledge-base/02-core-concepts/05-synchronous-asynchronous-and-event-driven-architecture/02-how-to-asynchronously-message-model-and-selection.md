# How to Design Asynchronous Processing: Choosing a Message Model

First ask whether the sender requests an action or reports a fact. Then decide whether one worker should complete the task or multiple subscribers should react independently.

## Commands, events and results

- **Command:** `GenerateThumbnail` or `ChargePayment` asks a specific owner to perform work. Carry a stable operation ID and define rejection and completion.
- **Event:** `PostCreated` or `OrderPaid` records a committed fact. Subscribers choose how to react. `SendWelcomeEmailEvent` is really a command; `UserRegistered` is an event.
- **Result:** acknowledging a message is not a job status API. Persist the outcome, result location or error under `job_id`. When needed, commit an event intent such as `VideoTranscoded` with the terminal transition.

## Four common mechanisms

| Mechanism | Unit of progress | Suitable work | Main cost |
|---|---|---|---|
| Work queue | Claimed task | Thumbnails, email | Lease renewal, retry and poison messages |
| Pub/sub | Independent subscription | Multiple reactions to one fact | Fan-out and slow subscribers |
| Replayable stream | Offset per partition and consumer group | CDC, analytics, index rebuilds | Retention, ordering and offsets |
| Durable workflow | Persisted step and history | Timers, approvals and compensation | State modeling and recovery |

### Work queues and competing consumers

Workers compete for tasks. One successful outcome is needed, but a crash before acknowledgment can trigger redelivery. If a lease expires, two attempts can overlap. Make the effect idempotent. A single shared queue is wrong for independent email and analytics subscribers: one may consume the only copy.

### Pub/sub and independent subscriptions

Give receipts and analytics separate subscriptions to `OrderPaid`. Each tracks delivery independently, but consumers can still compete for shared broker resources. Decide whether new subscribers start with future events or need retained history. One subscription does not imply exactly one delivery.

### Event streams and partition offsets

An append-only partition log lets consumers replay retained records. A group tracks progress per partition. In a design with one active reader per partition per group, partition count bounds that group's reader parallelism.

- `post_id` keeps related post changes together. Preserve producer order and guard consumer updates with versions.
- `user_id` groups a user's actions but can create a hotspot for a high-follower account.
- A random key spreads load but sacrifices entity locality.

### Durable workflows

A travel booking can reserve a flight, book a hotel and collect payment. Store step state, timers, retry policy and compensation together. If the hotel rejects the reservation, request cancellation from the airline. This is a new action, not a distributed database rollback.

## Push versus pull

| Mode | Benefit | Responsibility | Example |
|---|---|---|---|
| Broker push | No idle polling | Rate limiting, acknowledgment and redelivery with backoff | Webhook |
| Consumer pull | Control over batch size and intake | Polling, progress tracking and bounded in-flight work | Stream worker |

For webhooks, authenticate the delivery, enforce a timeout and retry transient failures with backoff. The recipient should verify and durably record the request before acknowledging it, then process slow work separately.

## Broker or database task table?

A task table works well for modest volume, few workers and a task that must commit with business data. Index pending tasks, claim them atomically and recover expired leases. In databases that support it, use `SELECT ... FOR UPDATE SKIP LOCKED` to lock eligible rows and set the lease owner and expiry in the same transaction. Commit before starting the work.

Add a broker for independent subscriptions, high throughput or long retention. An outbox relay can connect both mechanisms.

## Message contract

```json
{
  "event_id": "evt_01J...",
  "event_type": "PostCreated",
  "schema_version": 2,
  "occurred_at": "2026-08-13T18:00:00Z",
  "producer": "post-service",
  "aggregate_id": "post_42",
  "aggregate_version": 1,
  "trace_id": "trace_abc",
  "payload": {}
}
```

- Deduplicate by `event_id`, keeping it stable across redelivery.
- Route by `aggregate_id` and detect stale or missing updates with `aggregate_version`.
- Use `schema_version` for compatibility. `occurred_at` is useful for analysis but clock skew makes it unsafe for strict ordering.
- Link processing stages through `trace_id` and the business identifier.

An ID-only event requires a lookup that may return a newer state than the original event. A snapshot supports independent replay but increases payload size and can copy sensitive fields. Include the minimum immutable data needed for the action plus its version.

## Selection checklist

1. Is this a command, an event or a workflow?
2. Who must process it independently?
3. How far back must replay reach?
4. Which key defines order and where might load concentrate?
5. When may the consumer acknowledge, retry or record a final result?
6. Which mechanism meets those requirements at the lowest operating cost?
