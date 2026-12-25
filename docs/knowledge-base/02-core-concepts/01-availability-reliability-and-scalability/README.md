# Availability, Reliability and Scalability

Availability asks whether users can obtain service. Reliability asks whether the system keeps delivering correct results over time. Scalability asks whether those goals still hold as load grows. Define the goals before choosing replicas, caches or shards.

## Availability, reliability, durability, scalability and elasticity

You open your feed. The server answers `200 OK` at once, but the list is last week's. The server was up, and a monitor that only counts `200` responses reports no problem. But the answer was wrong, so the service was not reliable. Each word below names a separate promise.

| Concepts | Questions to answer | Common indicators | Counterexamples |
|---|---|---|---|
| Availability | Can users obtain service? | Successful request fraction or fraction of time serving | The page shows an error for ten minutes. |
| Reliability | Does the system keep producing correct results? | Correct completion rate, lost orders, duplicate effects | A reachable payment API charges twice. |
| Durability | Will acknowledged writes survive failures? | Object loss rate, restore verification | The only backup fails with the primary disk. |
| Scalability | Can added resources sustain the targets as load grows? | Sustainable throughput and concurrency, throughput per instance | One fast server cannot grow past its hardware limits. |
| Elasticity | Can capacity track demand quickly enough? | Scale-out time, scale-in time and excess capacity | Adding a machine manually takes two days. |

Two pairs are easy to confuse:

- **Available or correct?** Sometimes you must choose. A ticketing service that cannot reach its inventory may refuse to sell: it is less available, but no seat is sold twice.
- **Scalable or elastic?** Scalable: adding machines works. Elastic: they are added and removed as fast as demand changes. If that takes two days by hand, the system is scalable but not elastic.

## State your goals clearly with SLI, SLO and SLA

- **SLI (service level indicator):** a measured property such as success rate, p99 latency or message freshness.
- **SLO (service level objective):** a target for an indicator, such as 99.9% of valid feed requests succeeding over 30 days.
- **SLA (service level agreement):** a commitment to customers, including any consequences for missing it. Internal targets often leave a safety margin.
- **Error budget:** the fraction of eligible events that can miss the objective. For a 99.9% success target, it is 0.1%.

### Example: did the feed meet its target?

In 30 days the feed receives 100,000 valid requests. The SLO says 99.9% must return the correct feed within two seconds, so the error budget is $100{,}000 \times 0.1\% = 100$ failures. The success rate is the number of requests that meet this condition divided by all valid requests.

The month ends with 80 timeouts. Another 40 requests returned `200` quickly, but with the wrong content.

| What you count as a failure | Failures | Success rate | Result |
|---|---:|---:|---|
| Timeouts only | 80 | 99.92% | Met, with 20 failures to spare |
| Timeouts and wrong content | 120 | 99.88% | Missed by 20 failures |

Same month, opposite result. Define success before you discuss how many nines you need.

### Which indicator should you use?

Start from what the user would complain about:

| Complaint | Indicator | Feed target |
|---|---|---|
| "It doesn't work." | Success rate | 99.9% of requests return the correct feed within two seconds |
| "It's slow." | p99 latency | 99% of requests finish within 500 ms |
| "It's out of date." | Freshness | 99% of new feed entries appear within ten seconds |

A feed can be successful and fast but still out of date, so it needs all three. See the [News Feed targets](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/02-capacity-estimation-and-slo.md#slos-and-consistency-goals).

### When is another nine worth the cost?

Availability can also be measured by time. Each extra nine leaves a tenth of the downtime:

| Goal | Allowed downtime in 30 days (approximately) |
|---:|---:|
| 99% | 7 hours 12 minutes |
| 99.9% | 43 minutes 12 seconds |
| 99.99% | 4 minutes 19 seconds |

At 99.99%, a single five-minute outage uses more than the whole month's budget. If a person needs that long to react, consider automatic failover. That can pay off for payments, rarely for an internal report.

A testable objective specifies:

1. **Scope:** requests that load the home feed.
2. **Success:** the correct feed within two seconds.
3. **Window:** a rolling 30 days.
4. **Exclusions:** malformed requests and requests the user cancelled.
5. **Measurement point:** the gateway, which also sees requests that never reached a server.
6. **Grouping:** one figure per region if there are several, so a healthy one cannot hide a broken one.

## Reliability through controlled failure and recovery

Processes crash and networks lose messages. A reliable design says what can be lost, how the loss is noticed and how it is repaired.

### Example: Why does a post need to be "recoverable"?

Alice publishes a post. The service saves it, tells her "published", then sends a message to a background worker that adds the post to her followers' feeds.

The service crashes just before sending the message. Alice sees her post; her followers never will. No request failed, so nothing is retried. Each step can break in its own way:

| What goes wrong | What repairs it |
|---|---|
| The post is saved, but the message is never sent | Save post and message in one transaction; a separate process sends it (**outbox**) |
| The worker crashes halfway | The queue delivers the message again (**at-least-once delivery**) |
| The same message arrives twice | The worker makes sure repeating the work changes nothing: one feed entry per follower and post (**idempotency**) |
| The message fails every time | Set it aside for investigation (**dead-letter queue**) |
| A bug skips some followers and reports success | Regularly compare the feeds with the authoritative posts (**reconciliation**) |

Retry handles known failures. Reconciliation detects silent omissions. See [News Feed: Write Reliability](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/09-write-reliability.md).

For now, remember which problem each mechanism solves. How they work comes later, in [Reliable Delivery](../05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md).

## How redundancy improves availability, and why it’s not free

Take two servers, each available 99% of the time ($a$). Assume that they fail independently, that either can carry the full load, and that traffic always reaches a healthy one. Both are down for $1\% \times 1\% = 0.01\%$ of the time, so the pair is available 99.99% of the time:

$$
A = 1-(1-a)^2
$$

Now suppose every request also needs one database that is available 99.9% of the time and fails independently of the servers. At least one server **and** the database must work, so multiply:

$$
99.99\% \times 99.9\% \approx 99.89\%
$$

That is slightly worse than the database alone. A third server cannot lift it above 99.9%, so the next improvement has to come from the database.

### What do the copies share?

Real copies are rarely independent. A **failure domain** is a group of parts that one failure can take down together. Two servers are in the same one if they share:

- a rack, an availability zone or a database;
- a release or configuration, including its bugs;
- a certificate, a quota or an identity service.

So place copies in different failure domains:

| Where the copies are | What they survive | What they cost |
|---|---|---|
| Several servers | A server crash | Load balancing and health checks |
| Several availability zones | Loss of a zone, if the rest can carry the load | Cross-zone traffic and slower writes |
| Several regions | Loss of a region, if another one has the data and can take over | Replication lag, spare capacity and recovery drills |

### Health checks and traffic routing

- **Liveness** asks: should this process restart?
- **Readiness** asks: should this instance receive traffic now?

Suppose the liveness check also queries the shared database, and two failed checks, five seconds apart, trigger a restart. The database stops answering for 15 seconds. Every server fails both checks and restarts, so the service may still be down after the database is back. A shared dependency should raise an alert, not restart every instance.

## Choosing how to scale

"Support 100 million users" is not a capacity requirement. [Estimation](../../01-Back-of-the-Envelope/README.md) turns it into peak traffic, data size and bandwidth. Then decide what to add, and check that it helps.

### Example: more servers, little more throughput

A service must handle 3,000 requests/s. One server handles 500 requests/s. Each request makes one database query, and the database handles 2,500 queries/s.

| Setup | Requests/s the servers allow | Requests/s the database allows | Requests/s the service handles |
|---|---:|---:|---:|
| 4 servers | 2,000 | 2,500 | 2,000 |
| 8 servers | 4,000 | 2,500 | 2,500 |
| 8 servers, and a cache answers half the queries | 4,000 | 5,000 | 4,000 |

Doubling the servers added only 25%, because the limit moved to the database. More servers would add nothing. The database still handles 2,500 queries/s, but with the cache only every second request needs one, so it now allows 5,000 requests/s.

Scaling is a loop: find the resource that fills up first, relieve it, then measure again. Raise the load in steps and check that:

- throughput grows with each added instance;
- p99 latency and errors stay within the SLO;
- enough capacity remains when one instance or zone fails.

### Vertical and horizontal scaling

| Choice | Best fit | Limits and costs |
|---|---|---|
| Scale up: a bigger machine | Early systems or a single database | Hardware limits, possible downtime, and a bigger loss when that machine fails |
| Scale out: more machines | Servers that keep no state, or data that can be split | Routing, consistency and moving data |

Scale stateless servers first if they are the bottleneck. Splitting a database makes queries and transactions across the parts harder, so wait until measurements show the need.

## Availability and scaling decisions by case

When part of the system is unreachable, should it answer anyway or refuse? Compare the cost of a wrong answer with the cost of no answer.

| Operation | A wrong answer means | No answer means | Decision |
|---|---|---|---|
| Follow a short link | A visitor briefly reaches an old page | Every shared link looks broken | Answer from a cache |
| Buy the last seat | Two people own one seat | The buyer has to try again | Refuse |
| Open the feed | Some posts appear late | An empty home page | Show an older feed, but never a deleted post |

### URL shortener redirects

A region loses its database, but cached links keep working. That is right for nearly every visitor, within a limit: a link revoked for abuse must stop everywhere within, say, 60 seconds. So every cached copy expires at most 60 seconds after the database last confirmed the link, however many caches it passes through. A longer outage does break links.

Creating a link is different. If two pages get the same code, visitors reach the wrong site. When the service cannot check that a code is unused, it refuses.

### Ticket booking: reserving the last seat

Two regions lose contact while one seat is left. If each sells it, one confirmation is false. So a single authority assigns each seat, and a region that cannot reach it stops selling. The seat map may be a few seconds old; the confirmation may not.

Make this decision for each operation, not once for the whole system.

## Reliability and capacity checklist

Close the page and explain a design you know by answering these questions:

1. **What did we promise?** Name the operation, what counts as success, the target and the window.
2. **What must never be wrong?** Refuse the operation rather than break this rule.
3. **What can fail together?** Name what the copies share.
4. **How is lost work found and repaired?** Cover failures that nobody reports.
5. **What limits throughput now, and what will be next?**
6. **How do we know?** In a controlled test at peak load, take away a server or a zone and check the SLO.

## Common misunderstandings

- **"Three replicas guarantee three nines":** they may share a failure, and the switch to a replica can fail too.
- **“HTTP 200 means success”:** the content can be empty, wrong or old.
- **“Autoscaling absorbs every peak”:** new machines take time to start, and the database may already be the limit.
- **“A backup guarantees recovery”:** restore it regularly and check the data.

## Reliability and capacity in one sentence

Define correct service in measurable terms, then test redundancy and scaling against the failures and workload growth the system must tolerate.
