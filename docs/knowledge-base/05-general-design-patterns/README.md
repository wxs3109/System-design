# General Design Patterns

A design pattern explains how components cooperate across state boundaries. For example, a queue can redeliver a message, but it cannot recover a message that the producer never sent. A transactional outbox closes the gap between committing a change and publishing its event.

## Choosing a pattern by problem

Start with [choosing and explaining design patterns](00-how-to-select-and-express-patterns/README.md). Then follow the pressure in your case rather than applying every pattern.

| Problem | Pattern | Decision |
|---|---|---|
| Repeated reads overload the database | [Cache read path](01-cache-read-path/README.md) | Which values can be stale, and for how long? |
| Queries need more capacity or a different layout | [Read scaling and derived read models](02-read-scaling-and-derived-read-model/README.md) | Replica, materialized view or search index? |
| A committed change must reach consumers | [Reliable event publishing](03-reliable-event-publishing-path/README.md) | How will publication survive a crash? |
| Work outlasts the request | [Long-running tasks](04-long-running-task-submission-and-execution/README.md) | What does acceptance guarantee? |
| One action affects many targets | [Fan-out and aggregation](05-fan-out-and-aggregation/README.md) | When should distribution and merging happen? |
| Several services must complete one process | [Sagas and business workflows](06-saga-and-business-workflow/README.md) | Which steps require compensation? |
| Reports need repeatable inputs | [Batch and streaming pipelines](07-batch-and-streaming-data-pipeline/README.md) | When is output safe to publish? |
| A dependency can exhaust the request budget | [Resilient synchronous calls](08-resilient-synchronous-call-path/README.md) | Which attempts and fallbacks are safe? |
| One fault affects too many tenants | [Cells and multi-region topologies](09-cell-and-multi-region-topology/README.md) | Who owns writes during isolation? |
| A live system must be replaced | [Evolution and data migration](10-evolution-and-data-migration/README.md) | What evidence permits cutover or rollback? |

## Following a design through failure

1. **Normal path:** identify the source of truth, show each read and write, and mark the point at which the API responds. What remains unfinished?
2. **Failure path:** interrupt execution between two commits. What might be missing, duplicated, stale, partially complete or unknown to the caller?
3. **Recovery path:** identify who scans, retries, compensates, rebuilds or reconciles. How is progress recorded, and what proves recovery is complete?

For a concrete example, compare [message idempotency](../02-core-concepts/06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md), the [queue delivery contract](../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md), [outbox publication](03-reliable-event-publishing-path/README.md#commit-publish-and-consume) and the [news feed case](../06-case-design/02-specific-application-system/03-news-feed/README.md).

## Distinguishing similar patterns

| Alternatives | Key distinction |
|---|---|
| Cache or derived view | A miss can often load one object. A query-specific view may need a full rebuild. |
| Outbox or Saga | An outbox propagates committed facts. A Saga coordinates steps and compensations. They can work together. |
| Task or workflow | One worker can complete an independent task. A workflow persists decisions across steps and waits. |
| Bidirectional index or fan-out | An index supports two lookup directions. Fan-out sends work to many targets. |
| Pipeline or migration | A pipeline produces ongoing results. A migration eventually retires the old path. |
| Region or cell | Regions address geographic needs. Cells limit the scope of a fault. |

## Interview practice

Choose a [case](../06-case-design/README.md) and fill out a [one-page pattern card](00-how-to-select-and-express-patterns/README.md#building-a-one-page-pattern-card). Explain why a local transaction or direct call no longer meets the target. Separate [authoritative facts from derived copies](../03-data-and-storage/05-source-of-truth-and-derived-view/README.md), identify the most important failure window and name a recovery check. Finish with the added latency, storage, write amplification and operating cost.
