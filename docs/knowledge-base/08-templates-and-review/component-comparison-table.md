# Component comparison table

Choose a component only when its benefit justifies its failure modes and operating cost.

| Mechanism | Example pressure | Decision | Cost or failure mode |
|---|---|---|---|
| Cache | Repeated feed reads | Local or shared, invalidation policy | Stale data, load spikes on misses |
| CDN | Video or map tile delivery | Cache key, origin fetch, expiration | Stale content and transfer costs |
| Replication | Database failover | Synchronous or asynchronous, placement | Write latency or replica lag |
| Sharding | Metadata exceeds one node | Partition key, routing, migration | Skew and cross-shard work |
| Message queue | Bursty notifications | Delivery, ordering and retries | Redelivery and backlog |
| Load balancer | Uneven API load | Transport or application routing, health checks | Routing failures and connection state |
| Search index | Full-text retrieval | Indexed fields, refresh interval | Write amplification and indexing lag |

## Questions for each choice

- When would the simpler design still work?
- How does this component fail and what does the caller observe?
- Which metric triggers scaling, and how do you verify recovery?
