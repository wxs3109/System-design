# Sharding Case Studies and Design Checklist

## News Feed: partition the inbox by viewer

A home feed query reads one viewer's recent entries in rank order. Sharding by `viewer_id` keeps sorting and cursor pagination within one logical partition.

Fan-out on write touches many viewer partitions. Distribute ordinary posts asynchronously and merge high-follower accounts' timelines at read time. See [News Feed sharding](../../06-case-design/02-specific-application-system/03-news-feed/07-sharding-extension-news-feed/README.md#what-this-version-adds).

## Chat: ordering in large conversations

Route writes by `conversation_id` so one authority can assign sequence numbers per conversation. For a large group, separate ordering from delivery:

- Order message records within the conversation partition;
- Deliver messages in parallel by recipient or gateway;
- Partition history by `(conversation_id, time_bucket)`;
- Use a stable cursor across time buckets;
- Check current membership before delivery and replay so removed members cannot read new messages.

Keep ordering at the authority, but parallelize delivery and history reads.

## Ticket booking: protect seat ownership under contention

When a sale opens, one event can saturate its inventory shard. Protect the critical path:

- Admit requests through a bounded queue with expiring admission tokens;
- Give a hot event a dedicated shard so multi-seat holds stay local. If you shard by seating area instead, restrict each atomic hold to one area and limit the areas scanned for adjacent seats;
- Grant holds with conditional writes and authoritative expiry times;
- Allow only the current inventory owner to confirm a valid hold;
- Cache the map for browsing but confirm at the authoritative shard.

Never confirm the same seat in two regions and merge later. Refuse confirmation when authority is uncertain.

## Multi-tenant platform: routing tenants to cells

The control plane maps each tenant to a cell and placement epoch. Small tenants can share a cell; large tenants may need dedicated capacity. Fence the old cell before enabling writes in the new one. Both check the request epoch against their current authority.

Migration uses snapshots, incremental catch-up, verification, and short cutovers. Analysis tasks, backfill, and online queries use independent concurrency budgets to prevent migration traffic from creating noisy neighbors. For the case, see [Multi-tenant Platform](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md).

## Common mistakes

| Claim | Missing constraint | Design response |
|---|---|---|
| Hashing user IDs balances load | Activity can be skewed even with equal key counts. | Measure top keys and plan for large tenants. |
| Adding nodes balances load immediately | Existing records must move. | Plan snapshots, catch-up, fencing and verification. |
| A unique index on each shard is enough | Two shards may accept the same key. | Route each key to one authority or use a registry. |
| Parallel queries make full fan-out cheap | More calls add work and can worsen tail latency. | Build a derived index, cap fan-out or allow partial results. |
| Dual writes guarantee seamless migration | Writes can arrive out of order or reach only one store. | Keep one writer, replay its log idempotently and reconcile. |
| Bucketing eliminates hotspots | Read and transaction costs move elsewhere. | Define aggregation and freshness guarantees. |

## Sharding design checklist

- What is the measurable hard upper limit that sharding needs to break?
- Why are replicas, caches, indexes, or vertical scaling not enough?
- How many shards do the most common reads and writes access?
- What invariants and ordering requirements must be colocated?
- How skewed are bytes, QPS, CPU and growth across keys?
- Can a hot key be split safely? If not, which queue and rate limits protect it?
- Who maintains routing metadata, and how do clients detect stale versions?
- How does the target catch up with writes committed after the snapshot?
- How does cutover fence the old owner and enforce a single writer?
- Does migration include tombstones, indexes, consumer offsets and deduplication records?
- What are the deadline, partial failure and paging semantics for cross-shard queries?
- Where are global unique constraints enforced?
- Can migration and backfill be rate-limited, paused or reversed safely?
- Which metrics reveal hotspots by tenant, key and partition?
