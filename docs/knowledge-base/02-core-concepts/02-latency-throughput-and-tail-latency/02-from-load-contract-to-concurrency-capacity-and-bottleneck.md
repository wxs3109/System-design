# Estimating Concurrency, Capacity and Bottlenecks from Load

Start with the [back-of-the-envelope estimates](../../01-Back-of-the-Envelope/README.md): peak QPS, request sizes, working set, growth and failure margin. Use these inputs to identify the resource that limits safe throughput.

Active behavior and traffic distribution matter more than registered user count. Estimate how many internal operations a single incoming request triggers before sizing the service.

## Write the workload model first

Collect the inputs that determine peak work and failure margin:

| Dimensions | Required inputs | What will be affected |
|---|---|---|
| User behavior | DAU, daily operations per person, read/write ratio | Average request volume |
| Time distribution | Peak-to-average ratio, bursts, periodic jobs | Peak capacity and queueing |
| Request cost | Request and response sizes, calls per request, CPU time | Bandwidth, CPU, downstream calls |
| Data distribution | Hot keys, large tenants, large objects, shard skew | Single shard bottleneck |
| Data lifecycle | Daily growth, retention, replication, indexes and compression | Storage and maintenance work |
| Failure conditions | Instance or zone loss, cache invalidation, dependency slowdown | Safe capacity and degradation policy |

Suppose 30 million daily active users each read the feed 20 times a day. Average incoming QPS is:

$$
QPS_{avg}=\frac{3\times 10^7\times 20}{86{,}400} \approx 6{,}944
$$

A peak factor of four gives about 28,000 incoming requests/s. Reading 20 objects per feed or distributing one post to hundreds of followers can multiply the internal work.

## Estimate requests and bytes together

At 28,000 requests/s with an average response of 80 KiB, convert [binary size units](../../01-Back-of-the-Envelope/01-commonly-used-orders-of-magnitude-and-unit-conversions.md#decimal-and-binary-units) to bytes before calculating network bandwidth:

$$
B_{out}=28{,}000\times80\times1{,}024\text{ B/s}=2{,}293{,}760{,}000\text{ B/s}\approx2.14\text{ GiB/s}
$$

Network rates use decimal gigabits. Multiply bytes by 8 and divide by $10^9$ to get **18.35 Gbit/s** of payload before protocol overhead.

Small requests may instead be limited by TLS, serialization or random I/O. Estimate these quantities for each component:

- Logical QPS and physical operation amplification;
- Average and P99 bytes;
- CPU-seconds/s;
- Database IOPS, number of scanned rows and number of connections;
- Network bandwidth and new connection rate;
- Memory working set and cache hit rate.

## Estimating concurrency with Little’s law

In a stable system, mean concurrency $L$, arrival rate $\lambda$ and mean time in the system $W$ satisfy:

$$
L=\lambda W
$$

At 20,000 requests/s and an average end-to-end latency of 200 ms, the average number of requests in flight is:

$$
20{,}000\times0.2=4{,}000
$$

At the same throughput and one second of mean latency, about 20,000 requests would be in flight. A slow dependency can exhaust upstream memory, connections or worker threads and cause further queueing.

Use matching boundaries and a stable measurement window. When a queue grows continuously, arrivals outpace completions. Do not use an average concurrency estimate as a hard limit without checking tail latency, request sizes and memory.

## What happens after saturation?

At low load, more concurrency can improve throughput. Near saturation, requests queue and latency rises. Beyond the throughput plateau, context switching, garbage collection, contention, cache churn and retries can reduce useful throughput.

A node reaching 5,000 QPS at 100% CPU may already miss its SLO. If the load test shows that 3,000 QPS is the highest rate meeting p99, error and headroom targets, use 3,000 as safe capacity.

## Sizing the fleet for peak load and failure

For evenly distributed work, compare peak QPS, bandwidth $B$ and concurrency $C$ with the safe per-node limits. Round up the largest requirement and validate the combined workload:

$$
N_{steady}=\left\lceil\max\left(
\frac{QPS_{peak}}{QPS_{safe,node}},
\frac{B_{peak}}{B_{safe,node}},
\frac{C_{peak}}{C_{safe,node}}
\right)\right\rceil
$$

To survive one zone failure, check capacity in the remaining zones. With three equally sized zones, only two thirds of capacity remains after losing one. Running at 80% across all three leaves insufficient headroom. Include startup time, connection draining and dependency quotas.

## Find bottlenecks instead of just adding application instances

The throughput cap is determined by the necessary resources that are saturated first. Common signals:

| Phenomenon | Possible bottleneck | Verify first |
|---|---|---|
| High CPU, throughput grows nearly linearly with instances | Computation or serialization | Profile, CPU time per route |
| Low CPU but growing queues | Connection pool, lock, thread pool or downstream quota | Pool wait time, utilization and lock contention |
| High p99 on one shard despite healthy averages | Hot key or skew | Requests, bytes and queue depth per shard |
| Database overload after a drop in cache hit rate | Insufficient origin capacity | Miss rate, request coalescing and safe database throughput |
| Larger batches improve throughput but worsen p99 | Batch formation delay or head-of-line blocking | Batch wait, processing time and size distribution |
| DB becomes slower after adding application instances | Connection and query amplification | Total number of connections, slow queries, IOPS |

Adding front ends helps only when requests can spread out and shared dependencies have headroom. A global lock, single writer, hot shard or fixed downstream quota can still cap throughput.

## Compare cost per unit of work

Compare designs that meet the SLO by cost per million requests, gigabyte processed or minute of video. Extra replicas, rarely used caches and unbounded precomputation can cost more than they save.

## Signals that justify a redesign

Use measured pressure rather than a round number of registered users to trigger a redesign:

- Peak load is approaching safe capacity faster than new resources can come online;
- Tail latency rises sharply as load increases;
- A single shard or a single tenant is approaching the physical limit;
- The service misses its core SLO when a cache or zone fails;
- Cost per request worsens as traffic grows.
