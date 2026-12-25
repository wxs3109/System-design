# Measuring Latency, Throughput and Utilization

"The API took 100 ms" is not enough. Measured where, and for which requests? Define both before comparing systems.

## Basic terminology

One worker handles requests one at a time. Each request needs 20 ms of work. Three requests arrive at the same moment:

| Request | Waiting | Work | Response time |
|---|---:|---:|---:|
| First | 0 ms | 20 ms | 20 ms |
| Second | 20 ms | 20 ms | 40 ms |
| Third | 40 ms | 20 ms | 60 ms |

The third request takes three times as long as the first, although the work is the same. It waited. These words keep the two apart:

| Term | Meaning | In the example |
|---|---|---|
| Service time | Time spent working on a request | 20 ms |
| Response time | Waiting plus service time | 20 to 60 ms |
| Latency | Time between two points that you name | At the worker, the response time; at the client, the network as well |
| Arrival rate | Work entering per second | A burst of three, then nothing |
| Throughput | Work **completed** per second | At most 50 requests/s |
| Concurrency | Requests in progress at one moment, waiting or being worked on | 3, then 2, then 1 |
| Utilization | Share of capacity in use | 100% for 60 ms |

Two mistakes are common:

- **Counting accepted requests as throughput.** If 80 requests/s arrive and the worker completes 50, throughput is 50. Another 30 join the queue every second.
- **Trusting average utilization.** An average of 40% can hide one shard at 100%, and its users wait.

Choose a unit that matches the resource: requests/s for an API, bytes/s for file or video transfer, and I/O operations per second (IOPS) for a disk.

## Why latency percentiles matter

If 99 requests take 10 ms and one takes 5 s, the average is about 60 ms. No request took 60 ms. Most were much faster, and one user waited five seconds.

Percentiles describe the distribution instead. A p99 of 500 ms means that about 99% of requests finished within 500 ms. The slowest 1% took at least that long. Use p50 for the typical request, and p95 or p99 for the slow ones.

One in a hundred is not rare. If each request has a 1% chance of being slow, a user who sends 50 a day has a 39% chance of meeting at least one slow request that day.

## Clear measurement boundaries

The same request can have three correct latencies:

| Measured at | Latency | What it includes |
|---|---:|---|
| Client | 480 ms | Connection setup, network, retries and everything below |
| Gateway | 210 ms | From receiving the request to sending the response |
| Service | 90 ms | Its own queue, computation and database calls |

The user waits 480 ms while the service owner reports 90 ms. Both are right. If this request called the service once, even an instant service would save only 90 ms. Always name the two points.

## Correct bucketing and aggregation

**Never average percentiles.** Server A handles 9,000 requests, and each takes 100 ms. Server B handles 1,000 requests, and each takes 2,000 ms. Averaging their p99 values gives 1,050 ms. In fact 10% of all requests took 2,000 ms, so the combined p99 is 2,000 ms. Merge the measurements first, then calculate the percentile.

Do not add up the p99 values of the stages of a request either. The request that is slowest in one stage is usually not the slowest in the next. Measure the whole request.

Three more rules:

- **Put histogram buckets near the target.** With buckets ending at 100 ms and 500 ms, you cannot tell whether a 200 ms target was met.
- **Split by route, region and result.** A request that fails in 5 ms is not a fast success, so report errors and timeouts separately.
- **Avoid labels with unlimited values**, such as user IDs. They can overwhelm the monitoring system.

## Common measurement traps

### Coordinated Omission

A load test sends one request, waits for the reply, then sends the next. Replies normally take 10 ms. The server freezes for ten seconds, and the test records **one** slow request.

Real users do not wait for each other. At 100 requests/s, about 1,000 requests would have arrived during the freeze and waited. The test left them out, so its p99 looks far too good.

Send requests on a fixed schedule, whether or not earlier replies have arrived. Measure each wait from the planned sending time, and count requests that never finish. Check first that the test machine can keep up with the schedule. Otherwise you measure the test, not the service.

### Tests that are too kind

| The test uses | What it hides |
|---|---|
| Similar keys and sizes | Hot keys, large objects and large customers |
| Only a warmed-up system | Empty caches and new connections after a deployment |
| Only healthy dependencies | Slow databases, a lost zone and retries |

Safe capacity is the load that still meets the SLO during the failures you promised to survive.

## Example feed SLOs

- **Scenario:** a signed-in user reads the first page of the feed.
- **Boundary:** from the request's arrival at the regional edge to the last response byte sent by that edge.
- **Window:** rolling 28 days.
- **Targets:** 99.95% of valid requests succeed. For successful requests, p95 is below 200 ms and p99 below 500 ms.
- **Workload:** at most 20 items and 128 KiB per page, up to the declared regional peak.
- **Breakdown:** region, client type, cache hit or miss, and complete or partial result.

The boundary matters: this target says nothing about the user's own mobile connection. If that is the complaint, measure at the client too.

## Minimum monitoring set

| Question | Measure |
|---|---|
| Are users affected? | Request rate, errors and duration |
| Which resource is running out? | Utilization, waiting work (saturation) and errors for each resource |
| Why now? | Cache hit rate, dependency latency, age of the oldest queued task, and traces |

For example, p99 rises from 300 ms to 900 ms while the request rate and errors stay the same. CPU is at 45%. But the average wait for a database connection has grown from 2 ms to 600 ms. The percentile shows that users wait. The connection pool's waiting time shows where.
