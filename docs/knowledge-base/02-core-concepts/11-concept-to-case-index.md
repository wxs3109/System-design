# Concept-to-Case Index

This page is a map, not a lesson. Do not read it from top to bottom. Use it when something is wrong and you do not know which topic it belongs to. Before you begin a case, use the [list by case](11-concept-to-case-index.md#review-by-case).

## Diagnose by symptom

A user says: "I wrote a comment, and it is gone." Which topic is this? Many people answer at once: "Replication lag." Perhaps. But at least four different mistakes look exactly like this:

| Ask | If yes | Topic |
|---|---|---|
| Does the primary have it, but not the copy that was read? | The copy is behind | 2.4, read-your-writes |
| Do all copies have it, but not the finished list? | The event for the list was lost or is waiting | 2.6, outbox and backlog |
| Is it on no page, although it is in the list? | The pages moved while the user was reading | 2.11, cursors |
| Is it not in the database at all? | The app said "saved" too early, or another write replaced it | 2.6 and 2.10 |

So go in this order: **write down what the user sees, ask which facts would tell the causes apart, look at them, and only then choose a mechanism.** The same symptom with another cause needs another repair. A new cache helps with none of the four.

Now find the closest symptom:

- [Latency and backpressure](11-concept-to-case-index.md#latency-and-backpressure)
- [Delivery, duplicates and stale events](11-concept-to-case-index.md#delivery-duplicates-and-stale-events)
- [Transactions and consistency](11-concept-to-case-index.md#transactions-and-consistency)
- [Capacity and disaster recovery](11-concept-to-case-index.md#capacity-and-disaster-recovery)
- [Routing, ordering and query paths](11-concept-to-case-index.md#routing-ordering-and-query-paths)

## Latency and backpressure

| Symptom or question | Concept lessons | Typical cases |
|---|---|---|
| A few requests are slow despite a low average | [P95/P99](02-latency-throughput-and-tail-latency/01-metrics-definition-and-correct-measurement.md#why-latency-percentiles-matter), [fan-out](02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md#why-fan-out-amplifies-tail-latency), [queueing](02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md#why-queuing-worsens-near-saturation) and [deadlines](02-latency-throughput-and-tail-latency/03-latency-budget-deadline-and-critical-path.md#timeout-deadline-and-cancellation) | [API Gateway](../06-case-design/01-common-basic-system/02-api-gateway/README.md), [News Feed](../06-case-design/02-specific-application-system/03-news-feed/README.md) |
| A slow dependency exhausts all threads | [Deadlines](07-fault-tolerance-graceful-degradation-and-disaster-recovery/01-failure-model-timeout-and-overload-protection.md#how-timeouts-bound-resource-use), [load shedding](07-fault-tolerance-graceful-degradation-and-disaster-recovery/01-failure-model-timeout-and-overload-protection.md#overload-protection-bounded-queue-and-load-shedding), [bulkheads](07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md#bulkheads-limit-the-impact-of-failures) and [backpressure](02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md#propagating-backpressure) | [API Gateway fallback behavior](../06-case-design/01-common-basic-system/02-api-gateway/04-timeout-retry-and-fault-degradation.md#choices-when-dependencies-fail) |
| Workers cannot keep up with a write spike | [Queue buffering](02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md#what-queue-buffering-can-and-cannot-solve), [backpressure](02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md#propagating-backpressure), [retry classification](05-synchronous-asynchronous-and-event-driven-architecture/04-runtime-correctness-ordering-backpressure-retry-and-observability.md#classify-failures-before-retrying) and [dead-letter replay](05-synchronous-asynchronous-and-event-driven-architecture/04-runtime-correctness-ordering-backpressure-retry-and-observability.md#dead-letter-queues-and-safe-replay) | [Notification](../06-case-design/01-common-basic-system/07-notification-system/README.md), [Job Scheduler](../06-case-design/01-common-basic-system/06-job-scheduler/README.md) |

## Delivery, duplicates and stale events

| Symptom or question | Concept lessons | Typical cases |
|---|---|---|
| The database committed but the message was never sent | [Transactional outbox and relay](05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md#transactional-outbox), [delivery guarantees](05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md#delivery-guarantees-and-their-limits) | [News Feed Asynchronous Index](../06-case-design/02-specific-application-system/03-news-feed/04-asynchronous-index-version-news-feed/02-outbox-events-and-derived-indexes.md#why-do-we-need-outbox) |
| Duplicate messages cause double counting or charging | [Idempotency keys](06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md#scope-the-key-to-one-intent), [unique constraints and consumer deduplication](06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md#use-an-inbox-for-incremental-updates) | [News Feed write reliability](../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/09-write-reliability.md#feeditem-idempotent-writing), [Payment](../06-case-design/02-specific-application-system/09-payment-processing/README.md) |
| An out-of-order event restores deleted content | [Late updates after deletion](10-time-ordering-and-unique-id/02-event-ordering-and-logical-clock.md#a-late-update-after-deletion), [tombstones](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#read-repair-anti-entropy-and-tombstones) | [News Feed deletion](../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/07-post-deletion-and-consistency.md#delete-process) |

## Transactions and consistency

| Symptom or question | Concept lessons | Typical cases |
|---|---|---|
| Two users claim the same seat | [Conditional seat reservations](09-concurrency-control-and-distributed-transactions/01-concurrent-update-and-isolation-level.md#conditional-seat-reservation) and [isolation levels](09-concurrency-control-and-distributed-transactions/01-concurrent-update-and-isolation-level.md#how-to-choose-isolation-strength) | [Ticket Booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md) |
| A payment timed out. Did the charge go through? | [Unknown outcomes, idempotency and status queries](06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md#external-side-effects), [reconciliation](09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md#reconciliation-after-missed-events) | [Payment](../06-case-design/02-specific-application-system/09-payment-processing/README.md) |
| A workflow stops after only some services commit | [Saga](09-concurrency-control-and-distributed-transactions/03-local-affairs-2pc-and-saga.md#a-saga-coordinates-local-transactions), [compensation](09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md#designing-compensation-for-each-saga-step), [reconciliation](09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md#reconciliation-after-missed-events), [outbox](05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md#transactional-outbox) | [Ticket Booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md) |
| A replica returns old data | [Replication lag](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#asynchronous-replication), [read-your-writes](03-cap-and-consistency-model/03-consistency-model-and-session-guarantee.md#read-your-writes) | [Feed replica lag](../06-case-design/02-specific-application-system/03-news-feed/03-read-the-extended-version-news-feed/03-caching-replicas-and-consistency.md#replication-lag) |
| Should we accept writes during a network partition? | [CAP by operation](03-cap-and-consistency-model/02-cap-partition-and-pacelc.md#choose-per-operation-not-per-product), [leader fencing](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#fencing-after-leader-election) and [quorums](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#leaderless-replication-and-quorum-intersection) | [Object Storage](../06-case-design/01-common-basic-system/05-object-storage/README.md), [Ticket Booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md) |

## Capacity and disaster recovery

| Symptom or question | Concept lessons | Typical cases |
|---|---|---|
| One machine runs out of capacity | [When to shard](08-partition-sharding-and-hotspot/01-when-is-sharding-needed.md#which-constraint-justifies-sharding), [shard keys](08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md#evaluating-a-shard-key), [rebalancing](08-partition-sharding-and-hotspot/03-rebalancing-migration-and-failure.md#online-migration-protocol) | [Sharding the feed](../06-case-design/02-specific-application-system/03-news-feed/07-sharding-extension-news-feed/README.md#what-this-version-adds) |
| One tenant or account overwhelms the system | [Hotspots](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md#identifying-the-source-of-a-hotspot) and [tenant fairness](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md#multi-tenant-hotspots-and-fairness) | [News Feed: high-follower accounts](../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/05-celebrity-account-judgment-and-mode-switching.md#signals-for-switching-modes), [Multi-tenant Platform](../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md) |
| Replicas also lost the accidentally deleted data | [RPO and RTO](07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md#rpo-and-rto), [replication and backup](07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md#replication-backup-and-reconciliation) | [News Feed durability](../06-case-design/02-specific-application-system/03-news-feed/02-data-reliable-version-news-feed/README.md#design-summary) |
| Where should traffic go after a region fails? | [Regional failover](07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md#regional-failover-for-a-single-primary-database), [cells](../05-general-design-patterns/09-cell-and-multi-region-topology/README.md#choosing-an-isolation-boundary), [recovery drills](07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md#recovery-drill-and-fault-injection) | [Multi-tenant platform evolution](../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/12-evolution-route-and-current-boundary.md#recover-across-regions) |

## Routing, ordering and query paths

| Symptom or question | Concept lessons | Typical cases |
|---|---|---|
| Pages contain duplicate or missing records | [Snapshots](10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md#snapshot-pagination) and [keyset cursors](10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md#keyset-pagination-with-a-cursor) | [Home feed read path](../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/04-home-page-reading-and-feeditem.md#home-feed-read-path) |
| An old worker resumes after its lease expires | [Leases and fencing tokens](09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md#fencing-stale-workers), [execution attempts](04-stateless-and-stateful-service/04-scaling-and-recovery-of-stateful-service.md#job-scheduler-safe-execution-attempts) | [Operation scheduling domain](../06-case-design/03-platform-system/01-multi-tenant-data-platform/02-business-domain-design/05-operation-and-job-scheduling-domain.md#scheduling-and-admission) |
| Adding a node reshuffles almost all keys | [Shard routing](08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md#hash-sharding) and [rebalancing](08-partition-sharding-and-hotspot/03-rebalancing-migration-and-failure.md#online-migration-protocol) before consistent hashing and virtual nodes | [Key-Value Store](../06-case-design/01-common-basic-system/12-key-value-store/01-key-value-store-the-main-line-of-progressive-design.md#minimal-mechanism-consistent-hashing-with-virtual-nodes) |
| Two replicas accepted different writes for one key | [Quorums](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#leaderless-replication-and-quorum-intersection) and [read repair](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#read-repair-anti-entropy-and-tombstones), [vector clocks](10-time-ordering-and-unique-id/02-event-ordering-and-logical-clock.md#vector-clocks-and-version-vectors) | [Key-Value Store](../06-case-design/01-common-basic-system/12-key-value-store/01-key-value-store-the-main-line-of-progressive-design.md#option-b-vector-clocks--siblings-default-here) |
| A nearby search is slow with separate latitude and longitude indexes | [Query paths](../03-data-and-storage/04-index-and-query-path/README.md#choosing-composite-index-order) and [derived indexes](../03-data-and-storage/05-source-of-truth-and-derived-view/README.md#when-to-build-a-derived-view) before [cells and neighbours](../03-data-and-storage/10-specialized-indexes/03-spatial-index-cells-and-neighbours.md) | [Proximity Service](../06-case-design/02-specific-application-system/16-proximity-service/01-proximity-service-the-main-line-of-progressive-design.md#option-a-geohash-simple-default-for-interviews) |
| Finding one user's rank requires counting millions of rows | [Derived read models](../03-data-and-storage/05-source-of-truth-and-derived-view/README.md#when-to-build-a-derived-view) and [hot-key caching](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md#read-hotspots) before a [ranking index](../03-data-and-storage/10-specialized-indexes/02-ranking-index-and-rank-of-one-item.md) | [Leaderboard](../06-case-design/02-specific-application-system/17-leaderboard/01-leaderboard-the-main-line-of-progressive-design.md#4-pressure-rank-of-user-must-be-olog-n--in-memory-sorted-set) |
| Suggesting popular completions reads and sorts every match for a short prefix | [Index types](../03-data-and-storage/04-index-and-query-path/README.md#index-types-and-costs) before a [prefix index with stored top results](../03-data-and-storage/10-specialized-indexes/01-prefix-index-and-stored-top-results.md) | [Search Autocomplete](../06-case-design/01-common-basic-system/08-search-autocomplete/README.md) |

## Review by case

You want to work on a case. Go through its list and explain each point aloud in one or two sentences, *without* opening the link. Open only those that you could not explain.

- [News Feed](11-concept-to-case-index.md#news-feed) and [API Gateway](11-concept-to-case-index.md#api-gateway)
- [Payment and booking](11-concept-to-case-index.md#payment-and-booking) and [video streaming](11-concept-to-case-index.md#video-streaming)
- [Multi-tenant data platform](11-concept-to-case-index.md#multi-tenant-data-platform)
- [Key-value store, proximity service and leaderboard](11-concept-to-case-index.md#key-value-store-proximity-service-and-leaderboard)

## News Feed

Review before the case:

- [Read/write volume](02-latency-throughput-and-tail-latency/02-from-load-contract-to-concurrency-capacity-and-bottleneck.md#write-the-workload-model-first), [tail latency](02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md#why-fan-out-amplifies-tail-latency) and [caching](../05-general-design-patterns/01-cache-read-path/README.md#hits-misses-and-writes)
- [Replication and backups](07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md#replication-backup-and-reconciliation), [RPO and RTO](07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md#rpo-and-rto)
- [Outbox publication](05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md#transactional-outbox) for asynchronous indexing
- [Fan-out on read versus fan-out on write](02-latency-throughput-and-tail-latency/06-case-study-and-design-checklist.md#news-feed-fan-out-on-read-versus-fan-out-on-write)
- [Idempotency and out-of-order events](06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md#handle-out-of-order-delivery-separately), [replay and reconciliation](06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md#reconciliation-catches-failures-that-retries-miss)
- [User sharding and high-follower hotspots](08-partition-sharding-and-hotspot/05-case-study-and-design-checklist.md#news-feed-partition-the-inbox-by-viewer)
- [Cursor pagination and stable ordering](10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md#keyset-pagination-with-a-cursor)

Apply in: [News Feed design evolution](../06-case-design/02-specific-application-system/03-news-feed/README.md#how-the-nine-versions-build-on-each-other).

## API Gateway

Review before the case:

- [Stateless horizontal scaling](04-stateless-and-stateful-service/02-stateless-scaling-and-session-external.md#when-to-keep-compute-stateless)
- [Latency budgets](02-latency-throughput-and-tail-latency/03-latency-budget-deadline-and-critical-path.md#an-example-of-a-500-ms-budget) and [tail latency amplification](02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md#why-fan-out-amplifies-tail-latency)
- [Exponential backoff with jitter](06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md#exponential-backoff-with-jitter)
- [Circuit breakers](07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md#circuit-breaker-states-and-recovery-probes), [bulkheads](07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md#bulkheads-limit-the-impact-of-failures), [load shedding](02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md#load-shedding-and-graceful-degradation)
- [When to move long tasks off the request path](05-synchronous-asynchronous-and-event-driven-architecture/01-when-to-asynchronously-determination-methods-and-counterexamples.md#long-running-tasks)
- [Rate limiting and quotas](../07-security-and-observability/03-abuse-prevention-and-rate-limiting/01-rate-limiting-dimensions-algorithms-and-quotas.md#6-quotas-vs-rate-limits), [fairness](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md#multi-tenant-hotspots-and-fairness) and [observability](07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md#from-alerts-to-recovery-actions)

Apply in: [API Gateway](../06-case-design/01-common-basic-system/02-api-gateway/README.md).

## Payment and booking

Review before the case:

- [Conditional writes](09-concurrency-control-and-distributed-transactions/01-concurrent-update-and-isolation-level.md#conditional-seat-reservation) and [transaction isolation](09-concurrency-control-and-distributed-transactions/01-concurrent-update-and-isolation-level.md#how-to-choose-isolation-strength) to prevent overselling
- [Idempotency key scope](06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md#scope-the-key-to-one-intent) and [unknown payment outcomes](06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md#example-the-payment-result-is-unknown)
- [Sagas](09-concurrency-control-and-distributed-transactions/03-local-affairs-2pc-and-saga.md#a-saga-coordinates-local-transactions), [state transitions](09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md#conditional-state-transition) and [compensation](09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md#designing-compensation-for-each-saga-step)
- [Immutable ledger entries](03-cap-and-consistency-model/06-case-decision-matrix-and-verification-checklist.md#payment-and-ledger-integrity)
- [External callbacks and reconciliation](09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md#payment-confirmation-and-recovery)
- [Consistency requirements for inventory and balances](03-cap-and-consistency-model/06-case-decision-matrix-and-verification-checklist.md#compare-consistency-requirements)

Apply in: [Payment](../06-case-design/02-specific-application-system/09-payment-processing/README.md), [Ticket Booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md).

## Video streaming

Review before the case:

- [Control plane and data plane](04-stateless-and-stateful-service/04-scaling-and-recovery-of-stateful-service.md#control-plane-and-data-plane) for media delivery
- [Multipart uploads and idempotent completion](04-stateless-and-stateful-service/05-case-study-and-design-checklist.md#video-upload-durable-multipart-progress)
- [Asynchronous image processing](05-synchronous-asynchronous-and-event-driven-architecture/05-case-deduction-how-does-the-asynchronous-boundary-fall-into-the-design.md#image-upload-and-processing) as a model for video transcoding
- [Queue backpressure](05-synchronous-asynchronous-and-event-driven-architecture/04-runtime-correctness-ordering-backpressure-retry-and-observability.md#backpressure-and-backlog-drain-time) and [retries](05-synchronous-asynchronous-and-event-driven-architecture/04-runtime-correctness-ordering-backpressure-retry-and-observability.md#classify-failures-before-retrying)
- [Object storage](../03-data-and-storage/06-large-object-and-object-storage/README.md#object-storage-capabilities-to-verify), [replication](07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md#the-trade-off-between-synchronous-and-asynchronous-replication) and [CDN delivery](../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md#range-requests-and-large-objects)
- [Video bandwidth and playback quality](02-latency-throughput-and-tail-latency/06-case-study-and-design-checklist.md#video-streaming-why-qps-alone-misses-the-bottleneck)

Apply in: [Video Streaming](../06-case-design/02-specific-application-system/05-video-streaming/README.md).

## Multi-tenant data platform

Review before the case:

- [Control plane and data plane](04-stateless-and-stateful-service/04-scaling-and-recovery-of-stateful-service.md#control-plane-and-data-plane)
- [Tenant and workspace boundaries](../03-data-and-storage/08-multi-tenant-data-layout/README.md#ownership-and-isolation-boundaries) and [capacity isolation](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md#multi-tenant-hotspots-and-fairness)
- [Operations and attempts](04-stateless-and-stateful-service/01-first-identify-the-state-and-its-owner.md#operations-and-attempts), [leases and fencing tokens](09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md#fencing-stale-workers)
- [Fair scheduling](02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md#fairness-and-priority) across customers
- [Optimistic locking with versions or ETags](09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md#optimistic-locking-with-versions-and-etags) for item definitions
- [Atomic result commits](../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/08-from-item-to-operation-define-how-to-become-a-run.md#publishing-output-without-exposing-partial-writes) for snapshots
- [Cell isolation](../05-general-design-patterns/09-cell-and-multi-region-topology/README.md#choosing-an-isolation-boundary) and [regional failover](07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md#regional-failover-for-a-single-primary-database)

Apply in: [Multi-tenant data platform](../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md).

## Key-value store, proximity service and leaderboard

Review before the case:

- [Shard routing](08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md#hash-sharding) and [rebalancing](08-partition-sharding-and-hotspot/03-rebalancing-migration-and-failure.md#online-migration-protocol) for consistent hashing with virtual nodes
- [Leaderless replication and quorum intersection](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#leaderless-replication-and-quorum-intersection), including [the limits of intersection](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#why-quorum-intersection-does-not-imply-linearizability)
- [Version vectors](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#version-vector) for detecting concurrent writes and [conflict resolution](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#choosing-a-conflict-resolution-strategy)
- [Read repair, hinted handoff and anti-entropy](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#read-repair-anti-entropy-and-tombstones)
- [Spatial cell indexes](../03-data-and-storage/10-specialized-indexes/03-spatial-index-cells-and-neighbours.md) as [derived views](../03-data-and-storage/05-source-of-truth-and-derived-view/README.md#derived-view-contract) with [versioned updates](06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md#guard-state-transitions-with-versions)
- [Ranking indexes](../03-data-and-storage/10-specialized-indexes/02-ranking-index-and-rank-of-one-item.md) and rebuilding in-memory rankings with [idempotent event processing](06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md#use-an-inbox-for-incremental-updates) and [replay](../06-case-design/02-specific-application-system/17-leaderboard/01-leaderboard-the-main-line-of-progressive-design.md#5-pressure-the-memory-store-crashes--event-log-as-truth-board-as-derived-view)
- [Hot-key reads, read replicas and short-lived caches](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md#read-hotspots)

Apply in: [Key-Value Store](../06-case-design/01-common-basic-system/12-key-value-store/README.md), [Proximity Service](../06-case-design/02-specific-application-system/16-proximity-service/README.md), [Leaderboard](../06-case-design/02-specific-application-system/17-leaderboard/README.md).

## Review questions

Take a design that you know, for example the last case, and answer these ten questions about it. A question without an answer is the next thing to improve.

- Which records are authoritative, and which are derived or cached?
- How does each API distinguish success, failure and an unknown outcome?
- Which steps are synchronous, and when do deferred results become visible?
- Which operations can continue safely during a partition?
- How do consumers handle redelivery, reordering, backlog and permanent errors?
- How are invariants preserved under concurrent writes?
- Does the shard key match the access pattern? Where are the hotspots?
- Which stage dominates p99, and which work can be shed under overload?
- What do replicas, backups, failover and reconciliation each protect against?
- Which observable threshold would justify changing the design?
