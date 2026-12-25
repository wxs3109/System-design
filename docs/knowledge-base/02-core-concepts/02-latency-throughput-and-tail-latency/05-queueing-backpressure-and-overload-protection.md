# Queueing, Backpressure and Overload Protection

A short queue absorbs a burst. An unlimited queue turns a quick rejection into a long wait that ends in failure anyway.

## Why queuing worsens near saturation

When it is busy, a server can complete 100 requests/s on average. How long does a request take, including the wait?

| Arriving per second | Utilization | Average response time |
|---:|---:|---:|
| 50 | 50% | 20 ms |
| 90 | 90% | 100 ms |
| 99 | 99% | 1 s |

From 50% to 90% utilization, the time grows five times. From 90% to 99% it grows another ten times. Requests do not arrive evenly. A busy server has no idle moments left in which to clear a small burst.

The numbers come from the simplest queue model, M/M/1: one server, with arrivals and service times that vary randomly in a specific way (Poisson arrivals, exponential service times). With arrival rate $\lambda$ below service rate $\mu$:

$$
W=\frac{1}{\mu-\lambda}
$$

Real systems follow other curves, but waiting also rises steeply near full load. Find the safe utilization of your system with a load test, not with a universal percentage.

## Bounded Queue and Admission Control

How long should a queue be? Decide from the time a caller can wait, not from the memory you have. If the server completes 2,000 requests/s and a caller can wait 100 ms, about 200 requests may queue. A queue of 20,000 would fit in memory, but the last request would wait ten seconds.

Decide at the door, before expensive work begins:

1. Is there enough time left before the deadline?
2. Is this caller within its limit?
3. Is there room in the queue?

If not, reject at once with `429` (this caller sends too much) or `503` (the service is overloaded), and say when to retry. A fast rejection lets the caller react. A slow failure holds its resources too.

## Propagating backpressure

**Backpressure** tells the producer to slow down when the consumer cannot keep up.

| Situation | How to slow the producer | Watch out for |
|---|---|---|
| API | Limit concurrency and return `429` or `503` | Clients must wait before retrying |
| Message consumer | Fetch fewer messages, or pause | The age of the oldest message |
| Stream between services | The receiver grants a number of messages | One slow receiver blocking the others |
| Background jobs | Separate queue and limit | Jobs taking capacity from users |

If callers retry without a limit, backpressure only moves the queue to another place.

## What Queue Buffering can and cannot solve

A queue grows by arrivals minus completions. After a burst, one million tasks are waiting. Workers complete 15,000 tasks/s while 10,000 new ones arrive each second, so the queue shrinks by 5,000 tasks/s:

$$
\frac{1{,}000{,}000}{15{,}000-10{,}000}=200\text{ s}
$$

The queue bought time, and spare capacity after the burst cleared it. If 15,000 tasks/s kept arriving, the queue would never shrink. If more arrived, it would grow forever. A queue cannot fix a lasting shortage. For that you need more capacity, less work or a limit on arrivals.

## Load Shedding and Graceful Degradation

A service can complete 8,000 requests/s. Suddenly 12,000 arrive each second, and it accepts them all, first come, first served. A request stays in the queue even if its caller has given up.

The queue grows by 4,000 requests/s. After five seconds, 20,000 requests are waiting, and a new one waits 2.5 seconds. But callers give up after one second. The server now spends its time on answers that nobody is waiting for, and the retries add even more requests. It is fully busy, and almost nothing useful gets done.

Rejecting 4,000 requests/s from the start would have let the other 8,000 succeed. This is **load shedding**. If a queue has already built up, also drop the requests whose callers are gone. Which new ones should be rejected?

| Traffic | Arrives | Accepted | Why |
|---|---:|---:|---|
| Payment results | 500/s | 500/s | Losing one leaves an order unclear |
| Feed reads | 5,000/s | 5,000/s | The main purpose of the product |
| Recommendations | 3,000/s | 2,500/s | The page works without them |
| Exports | 3,500/s | 0/s | Can run later |

A gentler step is **graceful degradation**: keep answering, but do less work per request. Show recent posts instead of a personal ranking, or a slightly old value from the cache. Mark the answer as reduced. Never reuse an old permission to save work.

## Fairness and Priority

One customer submits 10,000 jobs, and a moment later another submits one. The service completes 100 jobs/s. In a single first-in, first-out queue, the second customer waits 100 seconds. With one queue per customer, served in turn, the job starts almost at once.

- Give each customer or type of traffic its own queue or limit.
- Count cost, not requests. A 1 GB export is not the same as a 1 KB read.
- Split large jobs into small pieces, so that others can run in between.
- Keep a small share for low-priority work. Otherwise it may never run.

## Why autoscaling cannot prevent immediate overload

Traffic doubles within ten seconds. A new server needs three minutes to be detected as necessary, started and warmed up. For those three minutes the existing servers must protect themselves by limits and short queues.

- Before an event that you know about, add servers in advance.
- Check that the database can take the connections and queries of the larger fleet. Otherwise scaling moves the overload there.

## Overload test

Raise the arrival rate step by step beyond capacity, without waiting for replies, and ask:

1. At what load do completed requests stop increasing?
2. Are the extra requests rejected quickly, and are they the right ones?
3. When the load falls again, how long does recovery take?
4. Do retries keep the load high after the users have left?
