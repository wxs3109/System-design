# Tail Latency and Fan-Out

A slow call that affects only 1% of requests can delay most pages if each page needs enough independent calls. Start by counting how many branches must finish.

## Why fan-out amplifies tail latency

Let $p$ be the probability that one branch finishes within its latency target. Suppose all $n$ branches have that same probability, are independent and must finish. The probability that all meet the target is:

$$
P(\text{all fast})=p^n
$$

The probability of at least one slow branch is:

$$
P(\text{at least one slow})=1-p^n
$$

If each of 100 independent shards has a 99% chance of finishing within 50 ms, the chance that at least one misses the 50 ms target is:

$$
1-0.99^{100} \approx 63.4\%
$$

Missing a latency target is not necessarily a timeout: a 60 ms reply can still beat a 200 ms deadline. Shared networks, pauses and hotspots can **correlate** branch delays. The independence estimate can then be too high or too low. Measure the joint behavior with traces and realistic load tests.

## Common sources of Tail Latency

| Source | Typical symptoms | Verification methods |
|---|---|---|
| Queuing | P99 suddenly rises when QPS is close to capacity | queue wait, concurrency, utilization curve |
| Garbage collection, scheduling and page faults | Periodic pauses and variation across instances | Pause duration, CPU steal time and page faults |
| Hotspots and skew | A few keys or shards are slow despite spare capacity overall | Compare latency by shard, key range and tenant |
| Large requests or slow queries | Latency grows with object size/scan volume | payload size, rows scanned, query plan |
| Cache miss | A second, slower peak in the latency distribution | Separate hit and miss latencies |
| Connection establishment and pool wait | Short service time but long total time | DNS/TLS, pool wait, new connection rate |
| Shared dependency delays | Several callers slow down together | Distributed traces and dependency metrics |
| Background work contention | Deterioration during compaction, backup, backfill | IO/CPU grouping and task time correlation |
| Retry | A single failure becomes a long delay and increases the load | attempt count, retry reason, total deadline |

## Reduce synchronous fan-out first

Before duplicating slow calls, reduce the number of branches that must finish:

- Precompute results or maintain an inverted index to avoid a scatter-gather query on every read;
- Use shard keys that match the access pattern so that a query falls on one or a small number of shards;
- Batch reads to reduce round trips and connection pool contention;
- Cache stable aggregation results;
- Move unnecessary dependencies out of the synchronous path;
- For search and recommendation, only query candidate shards or hierarchical aggregations instead of broadcasting to all nodes.

Precomputation adds writes and can leave derived data stale. Compare the read/write ratio, update frequency and freshness SLO before choosing it.

## Deadline and partial results

Decide which results are required:

- Search can merge returned shards before deadline and mark results as possibly incomplete;
- Recommendations can be filled with alternate content;
- For a 20-item feed, fetch extra candidates and skip optional enrichment if it times out;
- Do not infer a balance, permission or lock grant from partial data. Reject an unverifiable decision and report an uncertain write as pending.

Make partial results part of the API contract. Mark complete, degraded and failed responses separately in both the API and its metrics so that `200 OK` cannot hide degraded quality.

## Hedged reads for slow replicas

If a read exceeds a measured latency threshold, send a second request to another healthy replica. Accept the first result that meets the consistency contract and cancel the other request. Hedging reduces some long waits but adds load.

Check these conditions first:

- The operation is read-only or the side effects are strictly idempotent;
- The replicas can serve equivalent results and do not share the likely bottleneck;
- Only a small fraction of requests exceed the threshold;
- The system has spare capacity and a global hedge budget;
- The redundant call can be canceled or its cost is bounded.

Avoid hedging non-idempotent writes or requests to a saturated shared dependency. Duplicating every request immediately can double load and worsen the tail.

## Speculative execution for batch stragglers

One slow batch task can delay an entire stage. If the task is repeatable, start another attempt on a different worker. Write each attempt's output separately and use an atomic conditional commit to choose one winner.

As with hedged reads, repeated execution must not duplicate effects. Reject late commits from losing attempts. If the input itself is unusually large, duplicating the task may only double its cost.

## Tail-Tolerant Design Checklist

- Directly measure P99/P99.9 end-to-end without adding stage quantiles.
- Break down results by instance, shard, tenant, cache status and object size.
- Bound synchronous fan-out, per-branch deadlines and total parallelism.
- Differentiate between essential data and degradable enrichment.
- Cancel slow branches after expiration to avoid ghost work continuing to occupy resources.
- Give hedges and retries a shared budget and disable them under overload.
- Retest with cache misses, a slow shard and an unavailable zone.
