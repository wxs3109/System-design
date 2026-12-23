# Product Capabilities and Application Responsibilities

Managed services can reduce operational work. Verify each capability for the selected configuration and topology. The application still owns business semantics and recovery.

| Capability | What a product may provide | What the application must decide |
|---|---|---|
| Database transactions | Atomic commit, isolation and constraints | Invariants, transaction boundaries and safe retry after timeout |
| Replication | Copies, leader election and failover | Read guarantees, tolerable lag and unknown outcomes |
| Auto-sharding | Routing, migration, node expansion | Sharding keys, hotspots, cross-shard queries and transactions |
| Message queue | Durable storage, redelivery and dead-letter queues | Atomic publication intent, idempotency, poison messages, backlog and reconciliation |
| Event stream | Partition log, offsets and replay | Partition key, schema, business ordering and idempotent effects |
| Workflow engine | Timers, durable progress and activity retries | State transitions, compensation, idempotent activities and manual review |
| Distributed cache | Expiry and eviction | Key design, invalidation, stampede prevention, origin protection and tolerated staleness |
| Search engine | Inverted index, relevance and aggregation | Versioning, permissions, deletion and rebuilding |
| Object storage | Durable objects and lifecycle policies | Metadata consistency, orphan cleanup, access and recovery |
| CDN | Edge caching and origin fetches | Cache keys, expiry, private content and invalidation |
| Hosted monitoring | Metrics and log export | SLIs, SLOs, alerts, tracing and incident response |

## Multi-region writes and disaster recovery

Synchronous replication reduces the risk of confirmed write loss, but increases latency and may reject writes when there are insufficient replicas; asynchronous replication has lower latency, but risks replication lag and loss of recent writes during failover.

In active/active deployments, can two regions modify the same object? If so, define a conflict rule. For balances, inventory or access decisions that cannot safely merge, establish one authoritative order or divide ownership into disjoint allocations.

Replicas can copy accidental deletions and logical corruption. Set recovery targets, retain independent backups and test restoration and reconciliation.

## Responsibilities the application retains

- **Business semantics:** express invariants such as one sale per seat and total refunds no greater than the original payment through data models, conditional updates and state transitions.
- **Cross-system effects:** a database transaction rarely covers a separate broker, search index, cache and object store. Commit event intent locally, then plan for idempotent consumption, replay and reconciliation.
- **Recovery verification:** healthy replicas do not prove correct results. Compare orders with ledgers, stored objects with metadata and derived indexes with authoritative records.

## Product Contract Template

For each product, record its name, the problem it solves, the guarantees you rely on, what it does not guarantee, what the application must implement and how you will recover from failure.

For example, choose a managed event stream for durable publication and replay. Rely on ordering only within the configured partition boundary. Do not assume global ordering or exactly-once external effects. Use an outbox, idempotent consumers, compatibility checks, backlog alerts and a tested replay and reconciliation procedure.
