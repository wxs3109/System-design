# Queueing, Backpressure and Overload Protection

A bounded queue can absorb a short burst. An unbounded queue can turn immediate rejection into failure after a long wait, consuming memory, connections and the caller's remaining time.

## Why queuing worsens near saturation

Consider an M/M/1 queue with Poisson arrivals, independent exponential service times and a single server. With arrival rate $\lambda$, service rate $\mu$ and utilization $\rho=\lambda/\mu<1$, mean time in the system (waiting plus service) is:

$$
W=\frac{1}{\mu-\lambda}
$$

When $\lambda$ approaches $\mu$, the waiting time increases nonlinearly. For example, the average service capacity is 100 requests/s:

- At 50 requests/s, mean response time is 20 ms.
- At 90 requests/s, it is 100 ms.
- At 99 requests/s, it is one second.

Real workloads often have multiple workers and variable service times. Near saturation, small bursts can still cause long waits. Derive safe utilization from realistic load tests, not a universal CPU percentage.

## Bounded Queue and Admission Control

Decide before expensive work begins:

1. Check whether the request deadline is sufficient;
2. Check per-tenant, per-priority and global concurrency quotas;
3. Reject immediately when the queue reaches capacity or the expected wait exceeds the budget;
4. Return explicit `429` or `503`, and `Retry-After` if necessary;
5. Ensure observable state and bounded recovery for accepted tasks.

Size the queue from the wait budget. At 2,000 completions/s, 100 ms corresponds to roughly 200 queued requests at a steady service rate. A queue of 20,000 might fit in memory but take ten seconds to drain without new arrivals.

## Propagating backpressure

**Backpressure** tells upstream producers to slow down, pause intake or reject new work when a downstream stage cannot keep up.

| Scenario | Backpressure method | Precautions |
|---|---|---|
| Synchronous API | Concurrency caps, `429` or `503`, bounded connection pools | Clients need backoff and a retry budget. |
| Message consumer | Reduce prefetch, pause a partition or lower concurrency | Monitor oldest message age as well as queue depth |
| Streaming protocol | credit/window, bounded buffer | Prevent a slow consumer from holding up all partitions |
| Batch tasks | Separate queues, quotas and priorities | Keep background tasks from starving interactive traffic |

If callers retry without limit, backpressure only moves the backlog upstream. Align admission limits, queues, thread pools, database connections and downstream quotas.

## What Queue Buffering can and cannot solve

While the queue is nonempty, let $B$ be the backlog, $\lambda$ the arrival rate and $\mu$ the processing rate:

$$
\frac{dB}{dt}=\lambda-\mu
$$

A queue can absorb a short burst if workers have spare capacity after the peak. For one million queued tasks and a net drain rate of 5,000/s, the ideal catch-up time is:

$$
\frac{1{,}000{,}000}{5{,}000}=200\text{ s}
$$

A 60-second **drain-time** objective would be missed. Individual waiting time also depends on scheduling. Sustained arrivals above capacity require more capacity, less work or rate limiting. At equality there is no spare capacity to drain an existing backlog.

## Load Shedding and Graceful Degradation

During overload, protect critical invariants and reserve capacity for recovery. One possible order is:

1. Drop expired work where safe and return stored results for duplicate requests;
2. Restrict large tenants, hot keys and low-priority traffic;
3. Skip optional work such as personalization, recommendation explanations and prefetching;
4. Return a permitted stale value, default or partial result and mark it as degraded;
5. Reserve capacity for login, payment callbacks, status queries and control-plane recovery;
6. Stop accepting new writes if necessary to prevent cascading failure.

Choose the degradation order by business impact. Do not reuse stale grants when authorization fails. A feed can often fall back from personalized rankings to recent posts from followed authors.

## Fairness and Priority

A large task at the front of a FIFO queue can delay small tasks behind it. A busy tenant can fill the whole queue. Options include:

- Independent queues or concurrency caps per tenant/traffic class;
- Weighted Fair Queuing or Deficit Round Robin;
- Interactive queries take precedence over background backfilling, but a minimum share is reserved for the background to prevent permanent starvation;
- Split large tasks into small work units that can be preempted;
- Cost-weighted tokens instead of counting both 1 KB and 1 GB requests as one.

Priorities can cause starvation or priority inversion. Monitor rejections, wait times and completion latency by traffic class.

## Why autoscaling cannot prevent immediate overload

Autoscaling needs time to detect load, schedule instances and warm them up. Scaling the wrong tier can increase pressure on a slow dependency.

A safer combination is:

- Use concurrency limits and admission control for immediate protection.
- Buffer brief bursts in bounded queues.
- Scale on arrival rate, in-flight work, oldest task age and resource saturation.
- Pre-scale for predictable events.
- Respect global connection limits and third-party quotas as the fleet grows.

## Overload test

Increase the **arrival rate** independently of response time. Record the following:

- At what load does successful throughput stop increasing?
- When do p95, p99, queue wait and timeout rates rise sharply?
- Which resource saturates first?
- Are rejections fast, explainable and prioritized?
- How long does it take to clear the backlog and restore normal latency?
- Do retries, hedges or reconnects keep internal traffic high after external demand falls?

Under overload, protect critical paths, reject excess work early and verify recovery.
