# Concept to case index

Before starting a case, use section 2 to find the lessons to review. If you get stuck, match the symptom in section 1 to a concept, then follow the case link to see how the design applies it.

## 1. Check according to symptoms

| Symptom or question | Concept lessons | Typical cases |
|---|---|---|
| A few requests are slow despite a low average | [P95/P99](02-latency-throughput-and-tail-latency/01-metrics-definition-and-correct-measurement.md), [fan-out](02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md), queueing and [deadlines](02-latency-throughput-and-tail-latency/03-latency-budget-deadline-and-critical-path.md) | [API Gateway](../06-case-design/01-common-basic-system/02-api-gateway/README.md), [News Feed](../06-case-design/02-specific-application-system/03-news-feed/README.md) |
| A slow dependency exhausts all threads | [Timeouts and load shedding](07-fault-tolerance-graceful-degradation-and-disaster-recovery/01-failure-model-timeout-and-overload-protection.md), [bulkheads](07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md) and backpressure | [API Gateway fault degradation](../06-case-design/01-common-basic-system/02-api-gateway/04-timeout-retry-and-fault-degradation.md) |
| Workers cannot keep up with a write spike | [Queue buffering and backpressure](02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md), [asynchronous retries and dead-letter queues](05-synchronous-asynchronous-and-event-driven-architecture/04-runtime-correctness-ordering-backpressure-retry-and-observability.md) | [Notification](../06-case-design/01-common-basic-system/07-notification-system/README.md), [Job Scheduler](../06-case-design/01-common-basic-system/06-job-scheduler/README.md) |
| The database committed but the message was never sent | [Transactional outbox, relay and at-least-once delivery](05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md) | [News Feed Asynchronous Index](../06-case-design/02-specific-application-system/03-news-feed/04-asynchronous-index-version-news-feed/02-outbox-events-and-derived-indexes.md) |
| Duplicate messages cause double counting or charging | [Idempotency keys](06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md), [unique constraints and consumer deduplication](06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md) | [News Feed write reliability](../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/09-write-reliability.md), [Payment](../06-case-design/02-specific-application-system/09-payment-processing/README.md) |
| An out-of-order event restores deleted content | [Entity versions and state transitions](06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md), [tombstones](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md) | [News Feed deletion](../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/07-post-deletion-and-consistency.md) |
| Two users claim the same seat | [Conditional updates, uniqueness and transaction isolation](09-concurrency-control-and-distributed-transactions/01-concurrent-update-and-isolation-level.md) | [Ticket Booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md) |
| A payment timed out. Did the charge go through? | [Unknown outcomes, idempotency and status queries](06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md), [reconciliation](09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md) | [Payment](../06-case-design/02-specific-application-system/09-payment-processing/README.md) |
| A workflow stops after only some services commit | [Saga](09-concurrency-control-and-distributed-transactions/03-local-affairs-2pc-and-saga.md), [state transitions, compensation and reconciliation](09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md), [outbox](05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md) | [Ticket Booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md) |
| A replica returns old data | [Replication lag](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md), [consistency models and read-your-writes](03-cap-and-consistency-model/03-consistency-model-and-session-guarantee.md) | [News Feed read extension](../06-case-design/02-specific-application-system/03-news-feed/03-read-the-extended-version-news-feed/03-caching-replicas-and-consistency.md) |
| Should we accept writes during a network partition? | [CAP by operation](03-cap-and-consistency-model/02-cap-partition-and-pacelc.md), [leaders and quorums](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md) | [Object Storage](../06-case-design/01-common-basic-system/05-object-storage/README.md), [Ticket Booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md) |
| One machine runs out of capacity | [When to shard](08-partition-sharding-and-hotspot/01-when-is-sharding-needed.md), [shard keys](08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md), [rebalancing](08-partition-sharding-and-hotspot/03-rebalancing-migration-and-failure.md) | [News Feed Sharding Extension](../06-case-design/02-specific-application-system/03-news-feed/07-sharding-extension-news-feed/README.md) |
| One tenant or account overwhelms the system | [Hot keys, noisy neighbors and fair scheduling](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md) | [News Feed Celebrity Account](../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/05-celebrity-account-judgment-and-mode-switching.md), [Multi-tenant Platform](../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md) |
| Replicas also lost the accidentally deleted data | [Replication vs. backup, point-in-time recovery, RPO and RTO](07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md) | [News Feed Data Reliable Version](../06-case-design/02-specific-application-system/03-news-feed/02-data-reliable-version-news-feed/README.md) |
| Where should traffic go after a region fails? | [Failover and fencing](07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md), [cells](../05-general-design-patterns/09-cell-and-multi-region-topology/README.md), [recovery drills](07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md) | [Multi-tenant platform evolution](../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/12-evolution-route-and-current-boundary.md) |
| Pages contain duplicate or missing records | [Stable ordering, cursors and snapshots](10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md) | [News Feed home page reading](../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/04-home-page-reading-and-feeditem.md) |
| An old worker resumes after its lease expires | [Leases and fencing tokens](09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md), [execution attempts](04-stateless-and-stateful-service/04-scaling-and-recovery-of-stateful-service.md) | [Operation scheduling domain](../06-case-design/03-platform-system/01-multi-tenant-data-platform/02-business-domain-design/05-operation-and-job-scheduling-domain.md) |
| Adding a node reshuffles almost all keys | [Shard routing](08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md) and [rebalancing](08-partition-sharding-and-hotspot/03-rebalancing-migration-and-failure.md) before consistent hashing and virtual nodes | [Key-Value Store](../06-case-design/01-common-basic-system/12-key-value-store/README.md) |
| Two replicas accepted different writes for one key | [Quorums and read repair](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md), [vector clocks and last-writer-wins](10-time-ordering-and-unique-id/02-event-ordering-and-logical-clock.md) | [Key-Value Store](../06-case-design/01-common-basic-system/12-key-value-store/README.md) |
| A nearby search is slow with separate latitude and longitude indexes | [Query paths](../03-data-and-storage/04-index-and-query-path/README.md) and [derived indexes](../03-data-and-storage/05-source-of-truth-and-derived-view/README.md) before spatial indexing with Geohash | [Proximity Service](../06-case-design/02-specific-application-system/16-proximity-service/README.md) |
| Finding one user's rank requires counting millions of rows | [Derived read models](../03-data-and-storage/05-source-of-truth-and-derived-view/README.md) and [hot-key caching](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md) before sorted sets | [Leaderboard](../06-case-design/02-specific-application-system/17-leaderboard/README.md) |

## 2. Back-check by case

### News Feed

Review before the case:

- [Read/write volume](02-latency-throughput-and-tail-latency/02-from-load-contract-to-concurrency-capacity-and-bottleneck.md), [tail latency](02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md) and [caching](../05-general-design-patterns/01-cache-read-path/README.md)
- [Replication, backups, RPO and RTO](07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md)
- [Outbox and at-least-once delivery](05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md) for asynchronous indexing
- [Fan-out on write vs. fan-out on read](02-latency-throughput-and-tail-latency/06-case-study-and-design-checklist.md)
- [Idempotency and out-of-order events](06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md), [replay and reconciliation](06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md)
- [User sharding and celebrity hotspots](08-partition-sharding-and-hotspot/05-case-study-and-design-checklist.md)
- [Cursor pagination and stable ordering](10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md)

Apply in: [News Feed Progressive Evolution](../06-case-design/02-specific-application-system/03-news-feed/README.md).

### API Gateway

Review before the case:

- [Stateless horizontal scaling](04-stateless-and-stateful-service/02-stateless-scaling-and-session-external.md)
- [Latency budgets](02-latency-throughput-and-tail-latency/03-latency-budget-deadline-and-critical-path.md) and [tail latency amplification](02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md)
- [Timeouts, retries, backoff and jitter](06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md)
- [Circuit breakers and bulkheads](07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md), [load shedding](02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md)
- [When to move long tasks off the request path](05-synchronous-asynchronous-and-event-driven-architecture/01-when-to-asynchronously-determination-methods-and-counterexamples.md)
- [Rate limiting and quotas](../07-security-and-observability/03-abuse-prevention-and-rate-limiting/README.md), [fairness](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md) and [observability](07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md)

Apply in: [API Gateway](../06-case-design/01-common-basic-system/02-api-gateway/README.md).

### Payment and Booking

Review before the case:

- [Conditional writes and transaction isolation](09-concurrency-control-and-distributed-transactions/01-concurrent-update-and-isolation-level.md) to prevent overselling
- [Idempotency keys and unknown outcomes](06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md)
- [Sagas](09-concurrency-control-and-distributed-transactions/03-local-affairs-2pc-and-saga.md), [state machines and compensation](09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md)
- [Immutable ledger entries](03-cap-and-consistency-model/06-case-decision-matrix-and-verification-checklist.md)
- [External callbacks and reconciliation](09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md)
- [Consistency requirements for inventory and balances](03-cap-and-consistency-model/06-case-decision-matrix-and-verification-checklist.md)

Apply in: [Payment](../06-case-design/02-specific-application-system/09-payment-processing/README.md), [Ticket Booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md).

### YouTube

Review before the case:

- [Control plane and data plane](04-stateless-and-stateful-service/04-scaling-and-recovery-of-stateful-service.md) for media delivery
- [Multipart uploads and idempotent completion](04-stateless-and-stateful-service/05-case-study-and-design-checklist.md)
- [Asynchronous media processing](05-synchronous-asynchronous-and-event-driven-architecture/05-case-deduction-how-does-the-asynchronous-boundary-fall-into-the-design.md) for transcoding
- [Queue backpressure and retries](05-synchronous-asynchronous-and-event-driven-architecture/04-runtime-correctness-ordering-backpressure-retry-and-observability.md)
- [Object storage](../03-data-and-storage/06-large-object-and-object-storage/README.md), [replication](07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md) and [CDN delivery](../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md)
- [Bandwidth and tail latency for popular videos](02-latency-throughput-and-tail-latency/06-case-study-and-design-checklist.md)

Apply in: [YouTube](../06-case-design/02-specific-application-system/05-video-streaming/README.md).

### Multi-tenant data platform

Review before the case:

- [Stateless control plane and stateful data plane](04-stateless-and-stateful-service/04-scaling-and-recovery-of-stateful-service.md)
- [Tenant and workspace boundaries](../03-data-and-storage/08-multi-tenant-data-layout/README.md) and [capacity isolation](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md)
- [Operations and attempts](04-stateless-and-stateful-service/04-scaling-and-recovery-of-stateful-service.md), [leases and fencing tokens](09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md)
- [Fair scheduling](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md) for interactive requests and background jobs
- [Optimistic locking with versions or ETags](09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md) for item definitions
- [Atomic result commits](04-stateless-and-stateful-service/04-scaling-and-recovery-of-stateful-service.md) for snapshots
- [Cells, fault domains and cross-region recovery](../05-general-design-patterns/09-cell-and-multi-region-topology/README.md)

Apply in: [Multi-tenant data platform](../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md).

### Key-Value Store, Proximity Service and Leaderboard

Review before the case:

- [Shard routing](08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md) and [rebalancing](08-partition-sharding-and-hotspot/03-rebalancing-migration-and-failure.md) for consistent hashing with virtual nodes
- [Replication, quorum, sloppy quorum, conflict resolution and anti-entropy](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md)
- Spatial cell indexes as [derived views](../03-data-and-storage/05-source-of-truth-and-derived-view/README.md) with [versioned updates](06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md)
- Rebuilding in-memory rankings with [idempotent event processing](06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md) and [replay](06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md)
- [Hot-key reads, read replicas and short-lived caches](08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md)

Apply in: [Key-Value Store](../06-case-design/01-common-basic-system/12-key-value-store/README.md), [Proximity Service](../06-case-design/02-specific-application-system/16-proximity-service/README.md), [Leaderboard](../06-case-design/02-specific-application-system/17-leaderboard/README.md).

## 3. Review problem

After completing a case, review it with the following questions:

- Which data is factual and which is cached or derived index?
- What are the success, failure and unknown results of each API?
- Which steps are synchronous, which are asynchronous, and when are they visible to the user?
- When the network is partitioned, is each key operation selected consistent or available?
- How to deal with message duplication, disorder, backlog and permanent failure?
- How does concurrent writing rely on maintaining invariants?
- Does the shard key match the access pattern and where are the hot spots?
- Which segment is dominant in P99, and how to discard work when it is overloaded?
- What faults do replicas, backups, failovers, and reconciliations solve respectively?
- When does the current solution reach what target does it need to evolve?
