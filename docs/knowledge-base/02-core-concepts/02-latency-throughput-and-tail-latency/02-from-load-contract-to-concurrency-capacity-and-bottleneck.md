# Estimating Concurrency, Capacity and Bottlenecks from Load

Registered users do not load a system. Requests do. This lesson follows one feed service from its daily users to the number of servers, then looks for the resource that limits it.

## Write the workload model first

Collect the inputs that decide peak work:

| Input | Feed example | What it decides |
|---|---|---|
| Active users and reads per day | 30 million users, 20 reads each | Average request rate |
| Peak compared with average | 4 times | Peak capacity |
| Response size | 80 KB | Bandwidth |
| Internal work per request | 20 posts per page | Load on the post store |
| Skew | Millions read the same few posts | Load on one shard |
| Failure to survive | One of three zones | Spare capacity |

The average is:

$$
QPS_{avg}=\frac{3\times 10^7\times 20}{86{,}400} \approx 6{,}944
$$

At four times the average, the peak is about 28,000 requests/s. The post store sees more: $28{,}000 \times 20 = 560{,}000$ posts/s, before caching.

## Estimate requests and bytes together

At the same peak, each response carries 80 KB (80,000 bytes):

$$
28{,}000\times80{,}000\text{ B}=2.24\text{ GB/s}\approx17.9\text{ Gbit/s}
$$

Two servers with 10 Gbit/s network cards would run them at 90%, whatever their CPUs can do. With tiny responses, CPU or database reads would matter first. So estimate requests **and** bytes before you decide what is scarce. See [units and conversions](../../01-Back-of-the-Envelope/01-commonly-used-orders-of-magnitude-and-unit-conversions.md#decimal-and-binary-units).

## Estimating concurrency with Little’s law

[Little's law](../../01-Back-of-the-Envelope/01-commonly-used-orders-of-magnitude-and-unit-conversions.md#littles-law) gives the average number of requests in progress: arrival rate times average time in the system.

$$
L=\lambda W
$$

| Average latency | Requests in progress at 28,000 requests/s |
|---:|---:|
| 200 ms | 5,600 |
| 1 s | 28,000 |

The traffic did not change. One dependency became slower, and five times as many requests now hold memory and connections. This is how a slow database can take down the servers in front of it.

The formula needs a stable system. If more work arrives than is completed, the queue keeps growing and there is no steady average.

## What happens after saturation?

Load one server with more and more requests. The target is a p99 below 500 ms.

| Sent per second | Completed per second | p99 |
|---:|---:|---:|
| 1,000 | 1,000 | 300 ms |
| 3,000 | 3,000 | 450 ms |
| 4,000 | 4,000 | 900 ms |
| 5,000 | 4,800 | 3 s |
| 6,000 | 4,200 | Many timeouts |

The server can complete 4,800 requests/s, but it breaks the SLO long before that. Its **safe capacity** is 3,000 requests/s, the highest tested load that meets the target. In a real test, check the error rate and the other targets as well: a p99 of successful requests can look good while many requests fail.

In the last row, more load produces *less* completed work. The server spends its time switching between requests, waiting for locks and answering callers who have already given up.

## Sizing the fleet for peak load and failure

Divide each peak by the safe limit of one server, round up, and take the largest result:

| Resource | Peak | Safe limit per server | Servers |
|---|---:|---:|---:|
| Requests | 28,000/s | 3,000/s | 10 |
| Bandwidth | 17.9 Gbit/s | 4 Gbit/s | 5 |
| Requests in progress, on average | 5,600 | 1,000 | 6 |

Requests decide: ten servers, if the load is spread evenly. This is a first estimate. The third row uses the average latency of 200 ms, and a slow dependency would raise it quickly. And ten servers leave no room for a failure.

Suppose they run in three zones and must survive the loss of one. The two remaining zones need ten servers, so each zone needs five, and the fleet needs **15**. At peak each server then handles about 1,900 requests/s, 62% of its safe capacity. The rest is not waste. It is the room for a lost zone.

Finally, check that the database allows 15 servers to connect, and test the whole fleet under this load.

## Find bottlenecks instead of just adding application instances

The resource that fills up first limits the system. In a design you can calculate which one it is. In production you infer it from signals.

For example, p99 has tripled while CPU on the application servers is only 30%. The team adds servers, and p99 gets worse. The servers were not busy. They were waiting for the database, and every new server opened 50 more connections to it.

| What you see | Likely limit | Check first |
|---|---|---|
| High CPU everywhere, and more servers help | Computation | CPU time per route |
| Low CPU, but requests wait | Connection pool, lock or a downstream quota | Time spent waiting for each |
| One slow shard, healthy averages | A hot key or a large customer | Requests and bytes per shard |
| Database overload after the cache hit rate drops | Too little database capacity for the misses | Miss rate and safe database throughput |
| Larger batches: more throughput, worse p99 | Waiting for a batch to fill | Batch wait and processing time |

Adding servers helps only if work can spread across them and everything they share has room.

## Compare cost per unit of work

When several designs meet the SLO, compare what each costs per million requests or per gigabyte. Extra replicas and caches that are rarely used can cost more than they save.

## Signals that justify a redesign

Redesign because of measured pressure, not because the number of users is round:

- peak load will reach safe capacity before new resources can be added;
- one shard or one customer approaches the limit of a single machine;
- the SLO is missed whenever a cache or a zone fails;
- the cost per request rises as traffic grows.
