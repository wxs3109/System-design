# QPS and peak traffic estimation

## Get average QPS from user behavior

Basic formula:

$$\text{Average QPS}=\frac{\text{DAU}\times\text{Operations per user per day}\times\text{Requests per operation}}{86,400}$$

In interviews, $10^5$ seconds are used to approximate a day. Assume 100 million DAU, each person reads 20 times per day, each time generating one backend request:

$$\frac{10^8\times20}{10^5}=20,000\text{ QPS}$$

Dividing by 86,400 seconds gives about 23,148 QPS. Both estimates put average traffic in the tens of thousands of reads per second.

## Calculate different paths separately

Estimate these paths separately:

- Writes: creates, updates and deletes.
- Reads: point lookups, lists and searches.
- External requests versus internal fan-out.
- Synchronous operations versus background tasks.
- Traffic at each layer: API, cache and database.

An API request may check 20 shards or call 5 services, so 10,000 QPS externally does not mean that each internal component is also 10,000 QPS.

If a cache hit avoids all downstream work, use the average fan-out **per miss**:

$$\text{Downstream QPS}=\text{Incoming QPS}\times\text{Average Fan-out}\times(1-\text{Upstream Hit Rate})$$

## Peak-to-average assumptions

When measurements are unavailable, try these practice assumptions:

- Global consumer traffic: peaks at 2–3 times the daily average.
- Traffic concentrated around local commuting or evening hours: 3–5 times the average.
- Ticket releases or major events: test spikes of 10 times the average or more. Model the burst duration separately.

These are not industry laws. During the interview, choose an integer and explain the basis:

$$\text{Peak QPS}=\text{Average QPS}\times\text{Peak Factor}$$

At 20,000 average QPS, a peak factor of three gives 60,000 peak QPS.

## Measuring peak traffic

Plot arrivals per second and per minute by region. Compare weekdays, holidays and campaigns. Check the 95th and 99th percentiles of window rates, the maximum, and how long each spike lasts. Include retries, crawlers, batch work and failover traffic.

A daily peak assumption of 3× may miss a one-minute surge of 50×. A bounded queue can absorb temporary excess if callers can wait and workers can drain it afterward. A rate limiter can reject excess work. Neither creates capacity for a sustained overload.

## Concurrency estimation

Use [Little's law](01-commonly-used-orders-of-magnitude-and-unit-conversions.md#littles-law):

$$\text{Concurrency}\approx\text{QPS}\times\text{Average Latency in Seconds}$$

If the peak is 60,000 QPS and the mean end-to-end latency is 200 ms:

$$60,000\times0.2=12,000$$

During a stable peak, that is an average of 12,000 requests in flight. For long-lived WebSocket connections, estimate simultaneous online users multiplied by open connections per user. Short request latency does not measure connection lifetime.

## How the read/write ratio affects design

Suppose users create 100 million items per day. In steady state, with 100 reads per item over its lifetime, this implies roughly 1,000 writes/s and 100,000 reads/s on average. Estimate a separate peak factor for each path.

Read-heavy workloads may benefit from caching, a CDN, read replicas or materialized views. Write-heavy workloads may benefit from batching, partitioning or asynchronous indexing. Check request cost, object size, skew and consistency before deciding.

## Instance capacity and headroom

A rough calculation for the interview can be written:

$$
\text{Instances}
=\left\lceil
\frac{\text{Peak QPS}}{\text{Assumed QPS per Instance}}
\right\rceil
$$

At 60,000 peak QPS and an assumed capacity of 1,000 QPS per instance at the target latency, the minimum is 60 instances. To operate at 60% of that capacity, provision:

$$\frac{60}{0.6}=100\text{ instances}$$

Measure per-instance capacity under load. Then verify that the remaining instances can still serve critical traffic after a node group or availability zone fails.

## Retry Storm and Load Amplification

If 10% of initial requests fail and each failed request is retried once, attempts increase by 10%. Retries at multiple layers can multiply. Limit attempts within an end-to-end deadline, use exponential backoff with jitter, and shed excess load. Test simultaneous cache loss, failover and retries.

## Interview answer template

> 100 million DAU at 20 reads per person per day, so ~2 billion daily reads. At $10^5$ seconds a day, that’s about 20,000 QPS on average. Considering the evening peak, I assume a factor of three, giving 60,000 peak QPS. This multiple is an interview assumption; it is calibrated in production using minute-level traffic, burst duration, and failure retry data.

## Checklist

- [ ] Did I distinguish DAU from concurrent users?
- [ ] How many internal requests will a user operation generate?
- [ ] Did I estimate reads, writes, searches and background tasks separately?
- [ ] Did I distinguish the daily average, sustained peak and short bursts?
- [ ] Do hotspots and fan-out cause local peaks?
- [ ] Are failures, retries, and regional failover factored into capacity?
