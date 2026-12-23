# Stateless and Stateful Services

Can any healthy instance complete a request using only that request and shared dependencies? If so, the compute tier is stateless even though the system stores data.

## State management lessons

1. [Identifying State and Its Owner](01-first-identify-the-state-and-its-owner.md)
2. [Stateless Scaling and Session Externalization](02-stateless-scaling-and-session-external.md)
3. [Long-Lived Connections, Sticky Routing and Connection Draining](03-long-connection-sticky-routing-and-connection-draining.md)
4. [Scaling and Recovering Stateful Services](04-scaling-and-recovery-of-stateful-service.md)
5. [State Management Case Studies and Design Checklist](05-case-study-and-design-checklist.md)

## Test whether an instance is replaceable

1. Which facts, connections or checkpoints disappear with the instance?
2. What can a replacement reconstruct from requests, storage and logs?
3. What happens if affinity breaks?
4. Which state is authoritative, temporary or derived?
5. Is its scope a request, user, connection, partition or cluster?
6. How does it move during scaling, deployments and failover?

Sticky routing reduces relocation but cannot recover lost data.

## State placement trade-offs

| Choice | Benefit | Cost | Example |
|---|---|---|---|
| Stateless compute | Flexible routing and replacement | More reliance on shared stores | REST API |
| Local connections, external facts | Fast delivery and recoverable messages | Reconnection, presence expiry and draining | Chat gateway |
| Partitioned state | Locality and per-key order | Routing, hotspots, migration and failover | Scheduler |
| Disposable local state | Low latency | Lost on restart | Rebuildable cache |

Make compute replaceable where practical. If locality matters, assign an owner and define how another instance can safely take over.
