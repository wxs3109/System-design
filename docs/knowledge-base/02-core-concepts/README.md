# Core concepts

Use these concepts to choose a mechanism, explain its cost and verify recovery. Apply each decision to an operation in [Case Design](../06-case-design/README.md).

Start with [How to use core concepts](./00-how-to-use-core-concepts.md); for targeted review, use the [Concept-to-Case Index](./11-concept-to-case-index.md).

## Core concept topics

1. [Availability, Reliability and Scalability](01-availability-reliability-and-scalability/README.md): Specify an SLI and SLO, then identify failure domains and the load expected to grow.
2. [Latency, Throughput and Tail Latency](02-latency-throughput-and-tail-latency/README.md): Find capacity limits from load, queueing, the critical path and p99.
3. [CAP and Consistency Models](03-cap-and-consistency-model/README.md): Choose guarantees per operation rather than labeling a whole system CP or AP.
4. [Stateless and Stateful Services](04-stateless-and-stateful-service/README.md): Identify who owns each fact and how to recover after an instance fails.
5. [Synchronous, Asynchronous and Event-Driven Architecture](05-synchronous-asynchronous-and-event-driven-architecture/README.md): Define acceptance, choose a message model and plan for redelivery and backlog.
6. [Idempotency, Retry and Deduplication](06-idempotency-retry-and-deduplication/README.md): Resolve timeouts without repeating side effects.
7. [Fault Tolerance, Graceful Degradation and Disaster Recovery](07-fault-tolerance-graceful-degradation-and-disaster-recovery/README.md): Contain failures, protect invariants and meet recovery objectives.
8. [Partitioning, Sharding and Hotspots](08-partition-sharding-and-hotspot/README.md): Choose shard boundaries and plan for hotspots, migration and cross-shard work.
9. [Concurrency Control and Distributed Transactions](09-concurrency-control-and-distributed-transactions/README.md): Protect invariants with conditional updates, locks, leases, Sagas and reconciliation.
10. [Time, Ordering and Unique IDs](10-time-ordering-and-unique-id/README.md): Account for clock skew, event ordering, ID generation and stable pagination.
11. [From Core Concepts to Product Guarantees](12-navigation-from-core-concepts-to-production-product/README.md): Identify which guarantees a component provides and which the application must enforce.

## Shortest reading path

For a short path to your first case, read:

1. [Six-step design decision-making method](./00-how-to-use-core-concepts.md#six-step-decision-making-method);
2. [When to Use Asynchronous Processing](05-synchronous-asynchronous-and-event-driven-architecture/01-when-to-asynchronously-determination-methods-and-counterexamples.md);
3. [When CAP matters](03-cap-and-consistency-model/02-cap-partition-and-pacelc.md#when-cap-matters);
4. [Timeout and Safe Retry](06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md);
5. [Failure Model, Timeout and Overload Protection](07-fault-tolerance-graceful-degradation-and-disaster-recovery/01-failure-model-timeout-and-overload-protection.md);
6. [Concept-to-Case Index](11-concept-to-case-index.md).

## Connecting concepts to a design

Start with an action and the invariant or SLO it must protect. Estimate the load, choose a mechanism and explain the cost. Describe what remains after a failure and how to verify recovery.

| Question | Where to practice |
|---|---|
| How should I structure an interview? | [Interview method](../00-interview-method/README.md) |
| What peak traffic, bytes and failure margin should I plan for? | [Back-of-the-envelope estimates](../01-Back-of-the-Envelope/README.md) |
| Which store or component meets those requirements? | [Data and storage](../03-data-and-storage/README.md) and [infrastructure components](../04-Infrastructure-Components/README.md) |
| How do the components work together? | [General design patterns](../05-general-design-patterns/README.md) |
| How does the design change under real constraints? | [Case Design](../06-case-design/README.md) |

For example, a conditional seat update prevents overselling. The [ticket booking case](../06-case-design/02-specific-application-system/08-ticket-booking/01-ticket-booking-progressive-design-mainline.md#5-pressure-concurrent-buyers-on-the-same-seat) adds workload estimates, admission limits and payment recovery around that invariant.
