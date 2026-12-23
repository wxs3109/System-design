# Cache sizing and server counts

## Estimating the cache working set

The cache is not the total amount of historical data, but the hot data that you want to retain within a certain time window.

$$\text{Working Set}=\text{Unique Hot Objects}\times\text{Average Cached Object Size}$$

If users read 10 TB of distinct data daily and 20% of those bytes are hot, the one-day working set is about 2 TB before keys, replication, shard skew and headroom. For a longer window, count distinct hot objects across that window. Multiplying by days double-counts objects that stay popular.

## Impact of hit rate on backend traffic

$$\text{Backend QPS}=\text{Read QPS}\times(1-\text{Hit Ratio})$$

For 100,000 peak reads/s and one backend request per miss:

| Hit rate | Backend QPS |
|---:|---:|
| 90% | 10,000 |
| 95% | 5,000 |
| 99% | 1,000 |

Moving from 90% hits to 99% cuts backend reads to one tenth of the original load. Measure by endpoint, tenant, object size and time window: a global hit ratio can hide a hot partition.

## Realistic overhead of cache memory

Caching a 1 KB payload does not only consume 1 KB of memory. Also count:

- Key, object header, pointer and allocator fragmentation;
- TTL, version and eviction metadata;
- Data structure encoding;
- Replica and migration margins.

During the interview, you can add 20%–50% overhead to the payload, multiplied by the number of copies and margin. Validate the estimate with memory measurements on representative data.

## Service instance count

Estimate the minimum instance count independently for requests, CPU and network traffic. Use the largest requirement:

$$
N=\max\left(
\frac{\text{Peak QPS}}{\text{QPS per Instance}},
\frac{\text{Peak CPU Work}}{\text{CPU Capacity}},
\frac{\text{Peak Bandwidth}}{\text{NIC Capacity}}
\right)
$$

Use a common time window and per-instance capacities. Divide this lower bound by target utilization and round up.

For a QPS-limited service, assume 80,000 peak QPS, 1,000 QPS per instance at the target latency and 50% target utilization:

$$N=\frac{80,000}{1,000\times0.5}=160$$

This is just the starting capacity. Also verify memory, number of connections, bandwidth, and downstream limits.

## Single-machine assumptions available for interviews

Use these as **practice assumptions**, not guarantees:

- Lightweight stateless API: $10^3$ QPS per instance.
- In-memory key-value cache: $10^5$ simple operations/s per node.
- Database shard: $10^3$ simple writes/s or $10^4$ simple reads/s. Benchmark the actual mix rather than adding these limits.
- Cache memory: 64 GB or 128 GB usable per node.
- Network interface: 10 Gbit/s nominal capacity, with a lower sustainable payload rate.

These estimates distinguish tens of instances from thousands. Hardware and request cost can change them by orders of magnitude.

## Measuring per-instance capacity

Measure sustainable capacity at the target latency and error rate using representative stress testing:

1. Use payload, data size and read/write ratio close to production;
2. Use a dataset larger than the cache unless production also fits in cache;
3. Gradually increase pressure and observe throughput, P95/P99, errors and resource saturation;
4. Find the inflection point where latency starts to rise sharply;
5. Select a safe operating area below the inflection point;
6. Test node failure, rebalancing, deployment and cache cold start;
7. Retest regularly as code, instance types and data change.

The maximum throughput of a single machine is not a capacity target. Production typically runs at lower utilization to absorb bursts and failures.

## Redundancy and Failure Capacity

If the system is deployed evenly across three availability zones, each zone will bear one-third of the traffic under normal circumstances. After losing one zone, the remaining two zones each bear half of the original total traffic, which is a 50% increase relative to their respective normal loads.

With no immediate scale-out, provision each zone for at least half the total peak. This requires at least 150% of peak capacity across three zones, before additional headroom. Check failover delays, autoscaling and correlated failures.

## Cache failure capacity

When the cache is completely invalidated:

$$\text{Database Load}\rightarrow\text{Full Read QPS}$$

Databases usually cannot withstand this jump. Consider these safeguards:

- Request coalescing (single-flight);
- Randomized expiration times;
- Prewarming hot keys;
- Rate limiting, load shedding and graceful degradation;
- Restore in batches to avoid simultaneous backfills;
- Reserve backend emergency capacity.

Capacity estimation should calculate at least two scenarios: normal hit rate and full cache failure.

## Autoscaling limits

Autoscaling takes time:

- Metrics collection and scaling decisions take time;
- It takes time for new instances to start, load configuration and warm up;
- Databases and stateful sharding cannot expand as quickly as stateless services;
- Bursts may overwhelm dependencies before scaling is complete.

Keep baseline capacity for bursts. Scale ahead of predictable peaks, bound queues and shed or degrade lower-priority work during overload.

## Checklist

- [ ] Did I size the cache for the hot working set?
- [ ] Are memory overhead, copies and margins outside of the payload included?
- [ ] How does a lower hit rate affect backend QPS?
- [ ] Is the single-machine capability a stated assumption or a stress test result?
- [ ] Which limit comes first: CPU, memory, bandwidth, connections or downstream capacity?
- [ ] Is the capacity sufficient after an Availability Zone or node failure?
- [ ] Are cache cold start and autoscaling delays considered?
