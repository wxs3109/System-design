# Measuring Latency, Throughput and Utilization

“The API took 100 ms” needs a measurement boundary and a distribution. Define both before comparing systems.

## Basic terminology

| Indicators | Meaning | Common misuses |
|---|---|---|
| Latency | Elapsed time between two specified points | Leaving network time, queueing and retries unspecified |
| Service time | Time a resource actively spends processing a request | Confusing it with end-to-end latency |
| Response time | Waiting plus service time at the chosen boundary | Ignoring connection and download time in a client measurement |
| Throughput | Work completed per unit time | Counting accepted requests as completions |
| Arrival rate | Work entering the system per unit time | Assuming it always equals throughput |
| Concurrency | Requests, connections or tasks in progress at once | Confusing a count with a rate such as QPS |
| Utilization | Fraction of resource capacity in use | Looking only at average CPU and missing a saturated shard, core or quota |

Match the unit to the resource: requests/s for an API, records/s and bytes/s for a stream, IOPS and MB/s for storage, and egress Gbit/s for video. Track concurrent viewers separately. Break down traffic by route when requests have very different costs.

## Why latency percentiles matter

If 99 requests take 10 ms each and one takes 5 s, the average is about 60 ms. It overstates the wait for most requests and hides the 5-second delay for the slowest 1%.

The percentile $P_k$ is the value at or below which approximately $k\%$ of samples fall. Common uses:

- P50: Typical requests;
- P95: Common slow requests;
- P99/P99.9: tail and large-scale user experience;
- Max: Useful for anomalies, but extremely sensitive to individual noise and cannot replace quantiles.

Stage percentiles do not add up to an end-to-end percentile. The slowest requests at different stages may not be the same requests. Measure end-to-end latency directly and use stage distributions to locate delays.

## Clear measurement boundaries

The same API can have several latency measurements:

1. Client: DNS, connection establishment, TLS, upload, server processing, download and client retry;
2. Gateway: from receiving the complete request to writing the response;
3. Business services: internal queuing, computing, database and downstream RPC.

Name the boundary and use bounded dimensions, as in `http.server.duration{route,status,region}`. Use route templates rather than raw URLs. User IDs and other high-cardinality labels can overwhelm the monitoring system.

## Correct bucketing and aggregation

- The buckets of the histogram should cover the vicinity of the SLO. For example, if the target is 200 ms, there must be sufficient accuracy nearby.
- Do not average per-instance p99 values. Merge compatible histograms or sketches and recalculate the percentile for the combined distribution.
- Break down results by route, region, status and tenant tier. A healthy global percentile can hide a failed partition.
- Count errors and timeouts explicitly. Report successful-request latency separately from the distribution of all observed durations.

## Common measurement traps

### Coordinated Omission

A closed-loop generator that waits for one response before sending the next reduces its arrival rate when the service slows down. If real arrivals would continue, the test omits requests that would have queued and understates tail latency.

For independent arrivals, use an open workload model. Schedule requests at the intended rate and count client waits and unfinished requests. Ensure the generator has sufficient CPU, connections and bandwidth.

### Mixing cold starts and warm traffic

Just-in-time compilation, connection setup and empty caches affect early requests. Report cold starts, steady state and cache invalidation separately instead of silently dropping the first few minutes.

### Test data is too uniform

Uniform keys and fixed response sizes hide hotspots, large objects, deep pagination and tenant skew. Use anonymized workload distributions and test explicit worst cases.

### Testing only a healthy steady state

Test slow dependencies, hot shards, cache invalidation, zone loss, retries and reconnects. Safe capacity is the load that still meets the SLO under the failures the service promises to tolerate.

## Example feed SLOs

- **Scenario:** a signed-in user reads the first page of the feed.
- **Boundary:** from arrival at the North American edge to the last response byte sent by that edge.
- **Window:** rolling 28 days.
- **Targets:** 99.95% of valid requests succeed. For successful requests, p95 is below 200 ms and p99 below 500 ms.
- **Workload:** at most 20 items and 128 KiB per page. Validate at the declared safe regional peak and report overload separately.
- **Breakdown:** region, client type, cache hit or miss and degradation mode.

## Minimum monitoring set

Combine request and resource measurements:

- Request: Rate, Errors, Duration;
- Resources: Utilization, Saturation, Errors;
- Supporting signals: queue depth, oldest task age, cache hit rate, dependency latency and traces of the critical path.

Percentiles show how long users wait. Saturation helps explain which resource is running out of capacity.
