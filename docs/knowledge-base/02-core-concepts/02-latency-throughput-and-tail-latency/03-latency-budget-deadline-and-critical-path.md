# Latency Budget, Deadline and Critical Path

Allocate the end-to-end budget across network, queueing, compute, storage and required dependencies. Reserve time for the response instead of giving every dependency the entire timeout.

## Serial work and parallel branches

If the stages are completely serial, the end-to-end delay is approximately:

$$
T_{total}=T_{edge}+T_{queue}+T_{auth}+T_{service}+T_{store}+T_{response}
$$

If B and C start together and both are required, the wait is $\max(T_B,T_C)$. The slower branch determines the tail. If C is optional, consider moving it off the synchronous path.

The critical path is the longest chain of required work and waits in a trace. Optimizing other work may reduce costs without changing response time.

## An example of a 500 ms budget

Assume the Feed API's P99 target is 500 ms:

| Stage | Time budget | Description |
|---|---:|---|
| Edge, Routing and Networking | 60 ms | Region and TLS affect this value |
| Gateway processing | 25 ms | Authentication, rate limiting and routing |
| Feed service queueing and computation | 55 ms | Request scheduling and assembly |
| Timeline/Cache query | 90 ms | First batch of candidate IDs |
| Batch fetch of post bodies | 180 ms | Retrieve the required text |
| Response and safety margin | 90 ms | Serialization, transmission and jitter |

These are planning allocations, not additive stage percentiles. Measure end-to-end p99 directly and use traces to adjust the budgets.

## Timeout, Deadline and Cancellation

- **Timeout**: The maximum waiting time for a call, usually a relative duration.
- **Deadline**: The absolute time before which the entire request must be completed.
- **Cancellation:** a signal that the caller no longer needs the result. It does not undo committed work.

Propagate the remaining budget along the call chain. Reserve time for returning the response:

$$
T_{child} \le T_{deadline}-T_{now}-T_{return\ margin}
$$

For a 500 ms request, each hop gets only the remaining time minus a return margin. Skip work if the budget is exhausted. Propagate cancellation and enforce resource-level caps on operations that cannot be canceled.

Set timeouts per route using the end-to-end SLO and measured dependency latencies:

- Too long: stalled calls tie up threads, connections and memory.
- Too short: healthy requests fail and retries add load.
- Verify the chosen margin under peak traffic and dependency slowdowns.

## When should work leave the synchronous path?

Start by asking whether a piece of work affects the correctness of the current response:

| Work | Mechanism | Trade-off |
|---|---|---|
| Authentication and conditional seat reservation | Keep synchronous | Fail closed when a required decision cannot be made |
| Search indexing, notifications, analytics | Asynchronous | Shortens the request path but requires a lag budget and backlog recovery |
| Multiple independent reads | Bounded parallelism | Reduces serial waits; increases transient concurrency and downstream pressure |
| Repeated reads of popular data | Cache | Saves remote calls but introduces stale reads, invalidation and stampede risks |
| Many small I/O operations | Batch or merge | Reduces round trips but adds batch wait and larger requests |
| Large file transfer | Direct transfer to object storage or a CDN | Frees API capacity but requires scoped access and expiry |

See [job status after acceptance](../05-synchronous-asynchronous-and-event-driven-architecture/01-when-to-asynchronously-determination-methods-and-counterexamples.md#reporting-job-status) and [backlog recovery](../05-synchronous-asynchronous-and-event-driven-architecture/04-runtime-correctness-ordering-backpressure-retry-and-observability.md#backpressure-and-backlog-drain-time).

## Does caching shorten the critical path?

Consider caching expensive, repeated reads when the contract allows some staleness. Check:

- Hit rate and separate hit and miss latencies;
- Whether the origin can handle peak load if the cache fails;
- Whether hot keys will overwhelm a single node;
- Whether invalidation and version checking increase synchronous dependencies instead.

With hit rate $h$ and mean hit and miss times, expected latency is:

$$
E[T]=hT_{hit}+(1-h)T_{miss}
$$

A 99% hit rate can hide two-second misses. Check hit and miss distributions separately, especially during invalidation, and measure end-to-end percentiles directly.

## Limits of parallelization

Parallel calls concentrate work into shorter intervals. At 1,000 incoming requests/s and 20 shard calls per request, the downstream receives 20,000 calls/s. Specify:

- Per-request parallelism and global concurrency limits;
- Separate connection pools and concurrency limits for each dependency;
- Which partial results are acceptable;
- How to cancel outstanding work at the deadline;
- Individual throttling for hot shards.

## Optimization steps

1. Use an end-to-end trace to identify the critical path and where requests wait.
2. Remove optional work or defer it to background processing.
3. Combine remote calls, limit response sizes and avoid deep offset pagination.
4. Add a cache with a clear consistency contract for reusable results.
5. Bound parallelism by dependency capacity.
6. Tune instance size and implementation details once the bottleneck is clear.
7. Retest the end-to-end SLO with realistic traffic, peak load and injected failures.
