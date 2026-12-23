# DLQ, Replay, Reconciliation and Verification

## What belongs in a dead-letter queue?

Isolate malformed messages and work that exhausts its retry budget. Record expected business rejections as final outcomes rather than replaying them indefinitely. A dead-letter queue (DLQ) should retain:

- Original `event_id`, business ID, idempotency key;
- Producer and schema version;
- First and last failure times and number of attempts;
- Error code, target partition and trace ID.

Assign an owner, retention period, alerts and a repair procedure. Preserve the original event and business IDs during replay. Rate-limit replay against downstream capacity.

## Reconciliation catches failures that retries miss

A dropped publication or premature acknowledgment can leave nothing to retry. Reconciliation compares the expected result derived from authoritative data with the actual view:

| Source of truth | Derived result | Reconciliation action |
|---|---|---|
| Post and outbox row | Author timeline | Restore missing entries that are still visible |
| Published post and eligible follow relationship | Feed entry | Insert or correct the entry after checking visibility |
| Payment ledger | Order payment status | Correct the order or escalate for review |

Run a read-only audit before enabling repairs. Make repairs idempotent, rate-limited and resumable.

## End-to-end case: News Feed posting

The post service commits a post and its `PostCreated` outbox row together. If the relay crashes after publishing but before marking the row as published, the broker may receive the event twice.

The timeline worker enforces `UNIQUE(author_id, post_id)` and fan-out workers enforce `UNIQUE(user_id, post_id)`. Acknowledge after commit. Back off with jitter on transient errors and quarantine malformed messages. After repair, replay at a bounded rate with the original event, job and batch IDs. Reconcile against posts and follow relationships.

See [News Feed: Write Reliability](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/09-write-reliability.md#retry-and-dlq). For the effect of retries at several layers, see [API Gateway: retry amplification](../../06-case-design/01-common-basic-system/02-api-gateway/04-timeout-retry-and-fault-degradation.md#retry-amplification).

## Retry and replay metrics

- Retry rate grouped by dependency, error code and number of attempts;
- Retry success rate and extra traffic caused by retries;
- Idempotency key hits, conflicts and `IN_PROGRESS` age;
- Queue lag, oldest message age and redelivery rate;
- Dead-letter queue depth, oldest entry age and replay rate;
- Number and age of discrepancies found by reconciliation.

## Which faults to inject?

1. The server disconnects after commit but before responding;
2. The consumer crashes after committing its database transaction but before acknowledgment;
3. The same idempotency key arrives concurrently;
4. The same key carries different request bodies;
5. Old events arrive later than new events;
6. An event is replayed near the end of its deduplication window;
7. A large number of clients retry at the same time when the downstream is overloaded.

Verify one intended effect, a shrinking backlog and traceable dead letters. Resolve discrepancies or assign them to an explicit manual review queue.

## Recovery Checklist

- Does the DLQ have alerts, owners, retention periods and runbooks?
- Does replay preserve the original event and business IDs after repair?
- Can replay be paused and limited to the capacity left by live traffic?
- Which time windows, shards, tenants and business objects are affected?
- Which source of truth defines the correct derived result?
- Has a read-only audit verified the repair plan before enabling rate-limited changes?
- What evidence rules out duplicate effects and silent omissions after repair?
