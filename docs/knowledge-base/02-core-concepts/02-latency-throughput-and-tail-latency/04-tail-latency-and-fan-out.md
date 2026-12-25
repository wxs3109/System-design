# Tail Latency and Fan-Out

A slow call that affects only 1% of requests can delay most pages if each page needs enough independent calls. Start by counting how many branches must finish.

## Why fan-out amplifies tail latency

A search asks 100 shards and waits for all of them. Each shard answers within 50 ms in 99% of cases. How often is the whole search faster than 50 ms?

If one branch is on time with probability $p$, and the $n$ branches are independent, all of them are on time with probability $p^n$. At least one is late with probability:

$$
P(\text{at least one slow})=1-p^n=1-0.99^{100} \approx 63.4\%
$$

Almost two thirds of the searches miss 50 ms, although every shard looks excellent on its own dashboard. The rare slow answer of one shard has become the normal experience of the user.

| Shards that must answer | Searches with at least one slow shard |
|---:|---:|
| 1 | 1% |
| 5 | 4.9% |
| 20 | 18.2% |
| 100 | 63.4% |

Two cautions:

- **Late is not failed.** A shard that needs 60 ms misses the 50 ms target, but the search can still meet a 200 ms deadline.
- **Real branches are not independent.** A shared network or database makes them slow together, so the true figure can be higher or lower. Measure whole requests.

## Common sources of Tail Latency

When some requests are slow, ask which ones:

| Which requests are slow? | Likely cause | Check |
|---|---|---|
| All routes, near peak load | Queueing | Waiting time and concurrency |
| One key, shard or customer | Hotspot | Latency per shard and customer |
| Large results | Big responses or slow queries | Response size and rows scanned |
| The first read of an item | Cache miss | Hits and misses separately |
| Random requests on one server | Garbage collection or another pause | Pause times on that server |
| Everything during a backup | Background work | Disk and CPU use of that job |
| Requests that failed once | Retry | Number of attempts per request |

## Reduce synchronous fan-out first

There are four ways to shorten the tail. Start with the first, because it removes work. The last two add work.

Return to the search over 100 shards. If the data is arranged so that a query touches only five shards, 4.9% of searches meet a slow shard instead of 63.4%. To reach the same result with 100 shards, each shard would have to be on time in 99.95% of cases instead of 99%.

Ways to wait for fewer branches:

- choose a shard key that matches the query, so one or a few shards can answer;
- compute the result in advance and read it from one place;
- fetch many items in one call per shard instead of one call per item;
- move optional calls out of the request.

Computing in advance makes writes more expensive and results slightly old. It pays off when data is read much more often than it changes.

## Deadline and partial results

At 200 ms, 98 of 100 shards have answered. For a search, return what you have and say that results may be missing. Two slow shards should not cost the user the whole page.

This is only right if an incomplete answer is still useful:

- **Search, recommendations, likes:** return a partial result and mark it.
- **Account balance, permissions, stock:** do not guess. Reject the operation, or show it as pending.

Record partial results separately in the metrics. Otherwise `200 OK` hides the missing part.

## Hedged reads for slow replicas

Three replicas hold the same data. A read normally takes 10 ms, but 5% take longer than 30 ms because one replica happens to be busy. A **hedged read** waits 30 ms, then sends the same read to a second replica, uses the first acceptable answer and cancels the other read. If the second replica answers in its normal 10 ms, a slow read now takes about 40 ms at most, and only about 5% extra requests are sent.

Use it only if:

- repeating the operation is harmless, and the second replica's data is recent enough;
- the replicas are not slow for the same reason;
- there is spare capacity and a limit on the extra requests.

During overload, hedging makes things worse: more reads pass 30 ms, so more duplicates are sent. Switch it off then.

## Speculative execution for batch stragglers

A batch job can do the same: start the last slow task again on another machine and publish only one of the two results. This helps when the *machine* is slow. If the task itself has ten times more data, the second attempt is just as slow.

## Tail-Tolerant Design Checklist

1. How many branches must finish before the user gets an answer?
2. Which of them can be left out, and how does the user know?
3. When the deadline passes, is the remaining work cancelled?
4. Do retries and hedged reads share one limit, and do they stop under overload?
