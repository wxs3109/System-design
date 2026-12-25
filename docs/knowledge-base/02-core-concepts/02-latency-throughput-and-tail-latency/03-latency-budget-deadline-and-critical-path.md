# Latency Budget, Deadline and Critical Path

A request passes through many steps. This lesson asks which steps decide how long the user waits, how to share the time between them, and which ones to remove.

## Serial work and parallel branches

A feed request checks the login, loads a list of post IDs, then fetches three things in parallel:

```mermaid
flowchart LR
    A[Login 20 ms] --> B[Post IDs 60 ms]
    B --> C[Posts 150 ms]
    B --> D[Authors 40 ms]
    B --> E[Likes 90 ms]
    C --> F[Build page 30 ms]
    D --> F
    E --> F
```

Steps that follow each other add up. Parallel steps cost only as much as the slowest one that you must wait for:

$$
20+60+\max(150,40,90)+30=260\text{ ms}
$$

The longest chain of required steps is the **critical path**: login, post IDs, posts, build page. Making the likes twice as fast saves nothing. Cutting the posts from 150 ms to 100 ms saves 50 ms.

So look at a trace and find the critical path before you optimize anything.

## An example of a 500 ms budget

A target for the whole request must be shared among its steps. For a feed with a 500 ms p99 target:

| Step | Budget |
|---|---:|
| Edge, routing and network | 60 ms |
| Gateway: login and rate limits | 25 ms |
| Feed service: queueing and computation | 55 ms |
| Load the list of post IDs | 90 ms |
| Fetch the posts | 180 ms |
| Response and safety margin | 90 ms |
| **Total** | **500 ms** |

The table is a plan. It tells each team its share and shows at once that a new 150 ms step does not fit. It does not prove the p99 of the whole request, because stage percentiles do not add up. Measure that directly.

## Timeout, Deadline and Cancellation

- **Timeout:** how long one call may take, such as 300 ms.
- **Deadline:** when the whole request must be finished.
- **Cancellation:** a signal that nobody needs the result any more. It does not undo work that is already saved.

Suppose the request above has 500 ms. The first steps are slow today and have used 200 ms. Sending the response needs 60 ms. How long may the post fetch take?

$$
T_{child} \le T_{deadline}-T_{now}-T_{return\ margin}=500-200-60=240\text{ ms}
$$

A fixed timeout of 300 ms would be too long: the answer would arrive after 560 ms, when the user's request has already failed. Pass the **remaining** time along with each call. If too little is left, do not start the work. When the deadline passes, cancel what is still running.

A timeout can be wrong in both directions. If it is too long, stalled calls hold connections and memory. If it is too short, healthy calls fail and their retries add load. Set it from measured latencies, and check it at peak load.

## When should work leave the synchronous path?

A checkout does five things, one after another, before it answers:

| Step | Time | Would the answer be wrong without it? | Decision |
|---|---:|---|---|
| Reserve the stock | 120 ms | Yes, the item may be gone | Keep |
| Charge the card | 350 ms | Yes, the order may not be paid | Keep |
| Send the email | 200 ms | No | Later |
| Update recommendations | 150 ms | No | Later |
| Write analytics | 80 ms | No | Later |

The user waits 900 ms. If the last three steps run in the background, the user waits about 470 ms, plus a little time to store the background task safely.

Keep a step if the answer would be wrong without it. Move it out if it can be finished later. Later work still needs two decisions: how [the user sees its status](../05-synchronous-asynchronous-and-event-driven-architecture/01-when-to-asynchronously-determination-methods-and-counterexamples.md#reporting-job-status), and how it [catches up after a backlog](../05-synchronous-asynchronous-and-event-driven-architecture/04-runtime-correctness-ordering-backpressure-retry-and-observability.md#backpressure-and-backlog-drain-time).

For the steps that remain, there are other tools:

| Tool | Helps with | Cost |
|---|---|---|
| Run in parallel | Reads that do not depend on each other | More load at the same moment |
| Cache | Repeated reads that may be slightly old | Stale data and slow misses |
| Batch | Many small reads or writes | Waiting for the batch to fill |
| Direct transfer to object storage | Large files | Temporary, limited access to the storage |

## Does caching shorten the critical path?

A database read takes 200 ms. With a cache in front, a hit takes 5 ms and a miss takes 205 ms. The hit rate is 95%:

$$
E[T]=hT_{hit}+(1-h)T_{miss}=0.95\times5+0.05\times205=15\text{ ms}
$$

The average falls from 200 ms to 15 ms. The p99 gets slightly worse, from 200 ms to 205 ms: 5% of requests still miss, so the slowest 1% are all misses. To improve p99, fewer than 1% of requests may miss, or the misses themselves must become faster.

Plan for the day when the cache is empty, too. The database normally sees 5% of the reads. Without the cache it sees all of them, 20 times as many.

## Limits of parallelization

Parallel calls shorten the wait, but they do not reduce the work. At 1,000 requests/s with 20 parallel calls each, the next service receives 20,000 calls/s. Limit how many calls run at once, both per request and in total. Give each dependency its own limit, so that a slow one cannot use up all connections.

## Optimization steps

1. Find the critical path in a trace.
2. Remove steps, or move them to the background.
3. Merge remote calls and fetch less data.
4. Run independent reads in parallel, within limits.
5. Cache results that may be slightly old.
6. Measure the whole request again, at peak load and with cache misses.
