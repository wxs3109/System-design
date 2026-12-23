# Hotspots and Cross-Shard Operations

## Identifying the source of a hotspot

| Types | Examples | Common Signals |
|---|---|---|
| Hot key | Popular post or product | High QPS or lock contention for one key |
| Hot partition | Large tenant or popular event | High CPU, queue depth and p99 on one partition |
| Hot range | Monotonically increasing timestamps | Write IOPS concentrated in the newest range |
| Hot node | Several busy partitions on the same node | High node load with no single dominant key |
| Hot dependency | All shards call one registry | Healthy shards but a saturated shared service |

Average QPS masks hotspots. Compare per-partition load, top keys, tenant skew and oldest queue age using bounded metrics.

## Read hotspots

Combine a CDN, layered caches, request coalescing, replicas or precomputed views depending on the access pattern.

Replicating a hot key spreads reads but complicates invalidation. A cached seat map can help browsing; use the authority for reservations, balance checks and permission decisions.

## Write hotspots

A single invariant can force serialization. Match the mechanism to the operation:

- **Batching:** combine commutative increments such as view counts.
- **Striped counters:** distribute increments across buckets and sum them on reads.
- **Single writer:** buffer bursts without pretending the queue raises sustained throughput.
- **Preallocation:** assign disjoint inventory or quota to independent partitions.
- **Change the read path:** merge posts from high-follower accounts at read time.

Striped counters trade cheaper writes for costlier reads. A consistent exact total may require a coordinated snapshot; asynchronous totals introduce a freshness window.

## Cross-shard reads

Let $p$ be the probability that one shard meets a latency target. For $N$ independent shards with the same $p$, if the request waits for all of them:

$$
P(\text{at least one shard misses the target}) = 1-p^N
$$

This is a latency-target miss, not necessarily a timeout. Shared dependencies can correlate delays, so measure real branch behavior rather than treating the [independent fan-out model](../02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md#why-fan-out-amplifies-tail-latency) as a guarantee. To reduce read amplification:

- Create derived indexes organized by query dimensions;
- Limit fan-out width and propagate the remaining deadline;
- Aggregate in stages and flag partial results if the contract allows them;
- For a shared stable sort order, merge each shard's local top K into a global top K;
- Co-locate high-frequency paging data by owner.

Derived indexes reduce read costs but add write amplification, lag and rebuild work.

## Cross-shard writes and transactions

First try to colocate data that shares an invariant. If the operation must span shards, match the mechanism to its guarantee:

- **Two-phase commit:** commit across participating shards atomically, at the cost of coordination and potentially blocking recovery;
- **Saga:** commit steps locally and compensate when a later step fails definitively;
- **Escrow:** allocate disjoint shares of a global quota and spend only the local share. Coordinate transfers between shards;
- **Asynchronous derivation:** commit an authoritative change and its outbox row together, then update derived views later.

Transfers and locks require explicit invariants. Notifications, search indexes and statistics can often be updated asynchronously.

## Multi-tenant hotspots and fairness

Evenly distributed data can hide a noisy neighbor whose queries consume most of the CPU. Set per-tenant concurrency limits, scheduling weights, replay rates and storage quotas. Move large tenants to dedicated shards when shared limits are insufficient.
