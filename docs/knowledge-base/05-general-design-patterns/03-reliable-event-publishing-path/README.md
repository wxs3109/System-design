# Reliable Event Publishing

How do we publish an event even if the service crashes just after committing a business change? A **transactional outbox** stores the event in the same database transaction as the change. A background publisher, called a relay, forwards committed events to a broker.

## Why two independent writes are unsafe

- **Commit first:** the service can crash before publishing. The order exists, but downstream systems never hear about it.
- **Publish first:** the transaction can fail after a consumer acts on an order that never committed.

Retries alone cannot close this gap. A timeout leaves the outcome unknown. The invariant is that every committed change requiring publication has a recoverable publication intent, and a rolled-back transaction creates neither the change nor its event.

## Commit, publish and consume

| Participant | Responsibility | Persistent state |
|---|---|---|
| Business service and database | Atomically commit the fact and publication intent | Business record and outbox row |
| Relay | Find pending records and publish to the broker | Delivery status or change-log checkpoint |
| Broker | Buffer, retain and deliver events | Messages and delivery state |
| Consumer | Apply each logical effect once despite retries | Result, processed IDs or source versions |
| Reconciler | Compare expected and actual outcomes | Audit and repair progress |

### What each success means

1. **Commit:** validate the request, write the business change and outbox row, then commit. The API can confirm the change, not broker delivery or downstream visibility.
2. **Publish:** read committed events, send them to the broker and wait for the required acknowledgment. Only then mark them sent or advance a recoverable checkpoint. A crash after acknowledgment but before recording progress causes a repeat send.
3. **Consume:** apply the effect idempotently and commit the result before acknowledging the message or advancing the partition offset. Each subscription or group progresses independently.

For example, commit post `p42` and outbox event `e7: PostCreated(p42)` together. The relay might publish `e7` twice. The feed consumer inserts each entry under a unique `(user_id, post_id)` key and treats an existing matching entry as success. A duplicate delivery still leaves one entry per reader.

## Event identity and relay design

| Field | Purpose |
|---|---|
| `event_id` | Stable identity across retries, isolation and replay |
| `aggregate_type`, `aggregate_id` | Identify the affected business object |
| `event_type` | Describe the committed fact, such as `PostCreated` |
| `source_version` | Detect stale updates or gaps |
| `occurred_at` | Record business time, not delivery time |
| `payload` or reference | Provide required fields or a stable versioned lookup |
| `schema_version` | Select a compatible reader |
| `tenant_id` | Enforce isolation and route work |

An ambiguous `EntityUpdated` event may force consumers to inspect internal producer tables. A reference to the current row also cannot reconstruct the exact earlier version unless history is available.

### Polling versus change data capture

- **Polling:** start with indexed pending rows, bounded batches and recoverable claims. Account for polling delay, concurrent relays and cleanup.
- **Change data capture (CDC):** read committed outbox changes from the transaction log. Track positions, schema compatibility, access and log retention. Resume from durable progress, not the latest observed position.

Both approaches can duplicate publication. Preserve ordering where required by the aggregate. Remove outbox rows only after confirmed publication and the required audit and repair window. Compare the delivery contracts of [queues and pub/sub](../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md) and [event streams](../../04-Infrastructure-Components/07-event-streaming-platforms/README.md).

## Idempotent consumer effects

Prefer a business uniqueness constraint when one exists. Otherwise insert a processed-event record and apply the business change in **one target transaction**, applying the change only on the first insertion. A separate deduplication write can suppress unfinished work after a crash.

For external actions, use a stable operation key and an outcome lookup. A local transaction cannot atomically send a payment or email. If replay is possible from a [dead-letter queue (DLQ)](../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md#acknowledgment-and-redelivery), retain deduplication state through that window too. See [message idempotency and ordering](../../02-core-concepts/06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md).

## Failure windows and recovery

| Interruption | Observable state | Recovery |
|---|---|---|
| Transaction rolls back | Neither change nor event exists | Retry with the same request key |
| Commit succeeds but response is lost | Caller cannot tell whether the write succeeded | Look up the result by idempotency key |
| Relay stops before publication | Pending rows age | Resume scanning or replay from the checkpoint |
| Broker accepts before relay records progress | Duplicate publication possible | Republish under the original event ID |
| Consumer crashes before local commit | No committed local result | Broker redelivers or consumer resumes from its offset |
| Consumer commits before acknowledgment | Result exists on redelivery | Recognize the existing result and acknowledge |
| Permanent format error | Repeated failures | Isolate, repair and replay at a bounded rate |
| Consumer silently drops valid records | Lag may look normal | Reconcile with authoritative facts |

Assign an owner to alerts, repair and replay. A DLQ isolates failures; moving a record there is not business completion.

## Reconciliation and capacity

Compare expected IDs, counts and versions at a common processing boundary by tenant, time window or partition. Sample values and access decisions. Produce a discrepancy report before repairing with stable business IDs. Test replay for one tenant and check the impact on live traffic.

Estimate peak writes, events per write and bytes per event. Monitor pending count, oldest pending age, cleanup throughput, retries, duplicate rate, consumer lag and p95/p99 time from commit to visible results. Budget separate capacity for replay and backfill.

## Applications and simpler alternatives

Use this pattern for feed distribution, catalog indexing, order notifications and analytical event ingestion. A single local transaction suffices if it can update the fact and view together. A periodic scan may meet a relaxed freshness target. Low-value sampling may tolerate loss.

If all results must exist before the response, reconsider the transaction boundary. If services must compensate earlier actions, use a [Saga](../06-saga-and-business-workflow/README.md). An outbox does not create a distributed transaction.

## Interview checklist

- [ ] Which fact and event commit together?
- [ ] What does the API promise before the [asynchronous work](../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/README.md) completes?
- [ ] What happens when the relay or consumer crashes just before recording progress?
- [ ] Do [retry and deduplication rules](../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md) cover delayed DLQ replay?
- [ ] Which check detects incorrect output even when lag is zero?
