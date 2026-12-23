# Availability, Reliability and Scalability

Availability asks whether users can obtain service. Reliability asks whether the system keeps delivering correct results over time. Scalability asks whether those goals still hold as load grows. Define the goals before choosing replicas, caches or shards.

## Availability, reliability, durability, scalability and elasticity

| Concepts | Questions to answer | Common indicators | Counterexamples |
|---|---|---|---|
| Availability | Can users obtain service? | Successful request fraction or fraction of time serving | HTTP 200 responses contain errors. |
| Reliability | Does the system keep producing correct results? | Correct completion rate, lost orders, duplicate effects | A reachable payment API charges twice. |
| Durability | Will acknowledged writes survive failures? | Object loss rate, restore verification | The only backup fails with the primary disk. |
| Scalability | Can added resources sustain the targets as load grows? | Sustainable throughput and concurrency, throughput per instance | One fast server cannot grow past its hardware limits. |
| Elasticity | Can capacity track demand quickly enough? | Scale-out time, scale-in time and excess capacity | Adding a machine manually takes two days. |

A ticketing service may reject sales when it loses contact with the inventory authority. This reduces write availability but protects the guarantee that no seat is sold twice.

## State your goals clearly with SLI, SLO and SLA

- **SLI (service level indicator):** a measured property such as success rate, p99 latency or message freshness.
- **SLO (service level objective):** a target for an indicator, such as 99.95% of valid homepage requests succeeding over 30 days.
- **SLA (service level agreement):** a commitment to customers, including any consequences for missing it. Internal targets often leave a safety margin.
- **Error budget:** the fraction of eligible events that can miss the objective. For a 99.9% success target, it is 0.1%.

A rough calculation of availability by time:

$$
A = \frac{\text{Serviceable time}}{\text{Total time}}
$$

| Monthly Goal | Allowed unavailability time in 30 days (approximately) |
|---:|---:|
| 99% | 7 hours 12 minutes |
| 99.9% | 43 minutes 12 seconds |
| 99.95% | 21 minutes 36 seconds |
| 99.99% | 4 minutes 19 seconds |

Uptime can hide partial outages. To measure the user experience, count requests instead:

$$
A_{request}=\frac{\text{Valid requests that meet correctness and latency requirements}}{\text{All eligible requests}}
$$

### Example: News Feed should have multiple SLIs

A `200` response from `GET /feed` does not measure freshness. Over the same reporting window, consider separate targets:

- 99.95% of valid homepage requests succeed;
- Homepage read latency stays below 200 ms at p95 and 500 ms at p99;
- For ordinary authors, 99% of eligible feed entries appear within ten seconds and 99.9% within 60 seconds;
- For high-follower accounts, 99% of new posts are readable on the author timeline within five seconds.

Measure the two distribution paths separately. A single average can hide a slow path. See [News Feed: Capacity Estimation and SLO](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/02-capacity-estimation-and-slo.md#slos-and-consistency-goals).

### When is another nine worth the cost?

Compare the cost of another nine with the impact of downtime. Moving from 99.9% to 99.99% may add little value to internal reports, while a minute of failed payment authorizations can affect revenue. Include redundant capacity, failover automation and drills in the estimate.

A testable objective specifies:

1. **Scope:** which API, task or user journey counts?
2. **Success:** which status, correctness and latency conditions must all hold?
3. **Window:** is it a rolling 30 days, a calendar month or each five-minute interval?
4. **Exclusions:** how are cancellations, invalid requests and planned maintenance treated?
5. **Measurement point:** does the client, gateway or server measure the result?
6. **Grouping:** are regions, tenants, reads and writes evaluated separately?

## Reliability through controlled failure and recovery

Distributed systems experience process crashes, network packet loss, disk corruption, configuration errors, and dependency slowdowns. The goals of reliability design are:

- Contain the failure;
- Preserve invariants or explicitly reject unsafe operations;
- Identify affected users and data;
- Restore data and service;
- Verify outcomes rather than counting restarted processes.

### Example: Why does a post need to be "recoverable"?

A feed worker can fail after the post commits. Design recovery for each boundary:

- Commit the post and outbox row in one local transaction;
- Publish the event with at-least-once delivery;
- Make the worker idempotent with a business key;
- Move persistent failures to a dead-letter queue after exhausting retries;
- Reconcile the derived feed against authoritative posts.

Retry handles known failures. Reconciliation detects silent omissions. See [News Feed: Write Reliability](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/09-write-reliability.md).

## How redundancy improves availability, and why it’s not free

If two instances fail independently, each has availability $a$, either can carry the full load and routing never fails, ideal combined availability is:

$$
A = 1-(1-a)^2
$$

But in reality "independence" is a strong assumption. Two instances may share:

- The same database, rack, Availability Zone or DNS;
- The same misconfiguration and release version;
- The same identity service, certificate or quota;
- A defect triggered by the same input on both instances.

Choose redundancy that spans the failure domain you want to survive. Adding replicas within that domain may not help at all.

| Redundancy options | Benefits | New costs or risks |
|---|---|---|
| Stateless instances | Route around a process failure and scale out | Load balancing, health checks and consistent deployments |
| Database replicas in one region | Promote a healthy replica on primary failure; serve eligible reads | Replication lag, unsafe promotion and stale reads |
| Replicas in separate availability zones | Survive loss of a zone within a region if enough replicas remain | Cross-zone traffic and write latency |
| Cross-region disaster recovery | Restore service after regional loss | Replication lag, fencing, capacity and recovery drills |
| Multiple clouds | Reduce dependence on one provider | More networking and operational work, fewer shared platform features |

### Health checks and traffic routing

- **Liveness:** should the process restart? A brief downstream outage is not enough reason to restart every instance.
- **Readiness:** can the instance serve traffic now? Keep it out of rotation until required configuration loads. Prefer bounded admission for transient overload.
- **Deep health checks:** probe key dependencies for monitoring. Do not use a shared dependency failure to trigger fleet-wide restarts.

Incorrect health checks can restart every instance at once or trigger repeated failovers.

## Choosing how to scale

"Support 100 million users" is not a capacity requirement. Estimate at least:

- Peak read and write QPS, instead of just looking at the daily average;
- Active connections and request concurrency;
- Total data volume, daily growth and retention period;
- Object size, inbound and outbound bandwidth;
- Hotspot distribution, e.g. 1% of authors generate 50% of reads;
- Spare capacity for batch processing, replay and recovery.

Estimate mean concurrency in a stable system with Little's law:

$$
L = \lambda W
$$

At a steady 10,000 requests/s and a mean residence time of 200 ms, the mean number of in-flight requests is $10{,}000 \times 0.2=2{,}000$. Count retries and long-lived connections separately if they are outside that measurement.

### Vertical and horizontal scaling

| Choice | Best fit | Benefits | Limits and costs |
|---|---|---|---|
| Scale up | Early systems or a single database | Few software changes | Hardware limits, possible downtime and a larger failure domain |
| Scale out | Stateless compute, read-heavy workloads or partitionable data | Incremental capacity and fault isolation | Routing, consistency and rebalancing |

Scale stateless compute first if it is the bottleneck. Shard only when measurements justify the added cross-shard queries, migrations and transaction boundaries.

### Scalability is not just about maximum throughput

Increase load in stages and check:

- Whether p95 and p99 rise sharply;
- Whether the error rate and the age of the oldest task in the queue increase;
- Whether the throughput increases approximately with each additional instance;
- Which resource is saturated first: CPU, memory, connection pool, disk IOPS or downstream quota;
- Whether new capacity comes online before existing instances saturate;
- Whether enough capacity remains during a failure or replay.

Higher throughput is not a successful scaling result if tail latency or error rate breaches the SLO.

## Availability and scaling decisions by case

### URL shortener redirects

Redirects are read-heavy. If the contract permits brief staleness, use regional instances, caches and read replicas. Purge cached redirects on revocation and bound the delay across all cache layers. For example, a revoked link must stop redirecting everywhere within 60 seconds. When creating a short link, reject the write rather than assign the same code to different URLs if the authority is unreachable.

**Trade-off**: The read path favors availability and low latency, and the write path favors uniqueness and reliability.

### Ticket booking: reserving the last seat

If two regions independently sell the last seat during a partition, both may confirm it. Serialize reservations at one authoritative shard. Reject a hold when authority cannot be established.

**Trade-off:** give up some write availability to protect ownership. A stale seat map is acceptable; a stale confirmation is not.

### News Feed fan-out

Commit the post and outbox row before responding. Generate follower feeds asynchronously. For example, target 99% visibility within ten seconds. During a backlog, preserve direct reads and defer recommendations and notifications.

**Trade-off:** faster writes allow temporary feed lag. Budget for idempotency, monitoring, replay and reconciliation.

## Reliability and capacity checklist

1. Identify key user journeys and invariants, such as one charge per payment intent.
2. Define a success rate, latency or freshness SLO for each journey.
3. Estimate peak load, growth dimensions and hotspots instead of just reporting the total number of users.
4. List failure domains such as processes, nodes, availability zones and regions. Include operator errors in the fault model.
5. Decide when to reject a request, retry it, degrade the response or recover asynchronously.
6. Choose redundancy across failure domains and specify replication and failover behavior.
7. Reserve capacity for failures, retries, replay and scaling.
8. Validate SLOs, RPOs, and RTOs through fault injection and recovery drills.

## Common misunderstandings

- **"Three replicas guarantee three nines":** the replicas may share a failure domain, and failover can fail.
- **“HTTP 200 means success”:** blank, incorrect or severely stale results should not count.
- **“The average is fast”:** a slow tail can still breach the deadline for an entire customer segment.
- **“Autoscaling absorbs every peak”:** detection and warm-up take time, and shared dependencies may already be saturated.
- **“A backup guarantees recovery”:** verify a restore, document the recovery sequence and assign an owner.
- **"Same SLO for all features"**: Login, payments, search suggestions and offline reporting have completely different business costs.

## Reliability and capacity in one sentence

Define correct service in measurable terms, then test redundancy and scaling against the failures and workload growth the system must tolerate.
