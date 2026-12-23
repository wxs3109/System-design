# From Core Concepts to Product Guarantees

Start with the guarantee an operation needs. A product name alone does not specify the scope, configuration, failure behavior or remaining application work.

## Reading a product contract

- [Understanding product guarantees and their limits](01-correctly-understand-the-product-has-been-made.md)
- [Product capabilities and application responsibilities](05-product-capability-and-application-responsibility.md)
- [Product contract template](05-product-capability-and-application-responsibility.md#product-contract-template)

## Find the relevant mechanism

| Design question | Capability to examine | Lesson |
|---|---|---|
| How do we protect a write? | Transactions, constraints and conditional updates | [Storage selection](../../03-data-and-storage/03-storage-type-and-selection/README.md#relational-databases) |
| Which queries are efficient? | Indexes, point reads and range scans | [Query paths](../../03-data-and-storage/04-index-and-query-path/README.md#query-properties) |
| Who processes a task? | Queues and independent subscriptions | [Queues and pub/sub](../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md#choose-a-model-before-a-product) |
| How do we replay history? | Retention and offsets | [Event streams](../../04-Infrastructure-Components/07-event-streaming-platforms/README.md#consumer-groups-and-rebalancing) |
| How do we serve hot reads? | Expiry and invalidation | [Distributed cache](../../04-Infrastructure-Components/04-distributed-cache/README.md#ttl-eviction-and-memory-limits) |
| How does a long job resume? | Timers and durable steps | [Workflows](../../04-Infrastructure-Components/08-workflow-and-long-running-task-platforms/README.md#workflow-state-activities-and-timers) |
| Who owns a lease? | Discovery and coordination | [Coordination](../../04-Infrastructure-Components/09-service-discovery-configuration-and-coordination/README.md#what-a-coordination-store-provides) |
| How does a database commit lead to an event? | Outbox, CDC and relay | [Reliable event publication](../../05-general-design-patterns/03-reliable-event-publishing-path/README.md#commit-publish-and-consume) |
| What happens on a cache miss? | Cache-aside and fallback | [Cache read path](../../05-general-design-patterns/01-cache-read-path/README.md#hits-misses-and-writes) |
| How do the mechanisms fit together? | End-to-end guarantees and failure tests | [Case Design](../../06-case-design/README.md) |

## How deep to go

Know the operations, failure modes and recovery contract the design depends on. Study internals when they change a decision, explain an anomaly or are themselves the subject of the design.
