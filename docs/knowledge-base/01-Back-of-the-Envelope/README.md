# Back-of-the-Envelope

Back-of-the-envelope estimation is not a replacement for capacity planning, but uses a few assumptions to quickly determine orders of magnitude: approximately how many requests the system will handle, how much data will be generated, how much bandwidth will be consumed, and which components are likely to become bottlenecks first.

## From business scale to load

Use estimates to identify which limit matters. A peak of 100,000 requests per second (QPS) means little without the cost per request and a tested capacity per instance. A storage requirement of 2 PB per year tells you to investigate placement and retention, not which database to buy.

| Estimate | Next decision |
|---|---|
| Average and peak request rates | [Latency and throughput](../02-core-concepts/02-latency-throughput-and-tail-latency/README.md) |
| Object sizes, growth and retention | [Storage selection](../03-data-and-storage/03-storage-type-and-selection/README.md) |
| Working set, skew and per-node load | [Partitioning and hotspots](../02-core-concepts/08-partition-sharding-and-hotspot/README.md) |

## Whiteboard assumptions versus measurements

For mental arithmetic, round a day from 86,400 seconds to $10^5$ seconds and a month to 30 days. Use decimal units: $1\text{ KB}=10^3$ bytes and $1\text{ MB}=10^6$ bytes. If traffic is unknown, try a peak of three times the average. Vary the peak factor and assumed throughput per instance to see what changes.

For capacity planning, measure the actual payloads, read/write ratio, index and query cost, concurrency, cache hits and data distribution. Benchmark the intended hardware with the required replication, persistence and batching settings. Compare mean and tail latency under steady load, during bursts and after a node failure.

## Load assumptions to carry into the design

1. Record user counts, operations per day and sizes of requests and responses.
2. Estimate average QPS, peak QPS and burst duration for each path.
3. Calculate daily growth and total bytes over the retention period.
4. Separate ingress, egress and cross-region bandwidth.
5. Estimate the hot working set and load on the busiest partition.
6. Size the service tier for normal traffic and for a node or zone failure.
7. Mark each input as measured or assumed and identify the first limit that changes the architecture.

## Estimation guides

- [Common orders of magnitude and unit conversion](01-commonly-used-orders-of-magnitude-and-unit-conversions.md)
- [Average and peak QPS](02-qps-and-peak-traffic-estimation.md)
- [Storage Capacity](03-storage-capacity-estimate.md)
- [Bandwidth and Network Cost](04-bandwidth-and-network-cost-estimation.md)
- [Cache sizing and server counts](05-cache-and-server-number-estimation.md)
- [Complete Estimation Exercise](06-complete-estimation-exercise.md)

## Interview expression template

> For mental arithmetic I used $10^5$ seconds per day and assumed the peak was three times the average. Before provisioning, I would compare those assumptions with measured request rates and load tests.

> The exact count matters less than the first limit. If one partition cannot sustain peak writes after batching, I’ll compare shard keys against the busiest queries.
