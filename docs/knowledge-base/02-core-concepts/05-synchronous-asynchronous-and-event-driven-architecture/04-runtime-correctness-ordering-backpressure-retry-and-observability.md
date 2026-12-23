# Runtime Correctness: Ordering, Backpressure, Retry and Observability

Test the design when consumers slow down, events arrive twice or out of order, dependencies fail and replay competes with new traffic.

## Ordering within an entity

Global order requires coordination across otherwise independent work. Most services need order only within an entity: create an order before paying it, or apply a post edit before its later deletion.

For a fixed partition count $N$, route all events for an entity by the same key:

$$
partition = hash(aggregate\_id) \bmod N
$$

An offset orders appends within a partition, not the business actions or their effects. For example:

- A producer can retry an earlier write after a later one succeeds.
- Concurrent handlers can finish in the opposite order.
- Republishers can change the partition key across topics.
- Changing $N$ can send future records for the same key to another partition without moving its history.
- Delayed retries can arrive after newer events.

Carry a monotonic `aggregate_version`. Apply a complete snapshot only if it is newer. For dependent changes, pause on a gap, retrieve the missing events or rebuild from authoritative state.

Timestamps are not suitable for strict versions: clocks will drift, and it is entirely possible for two updates to fall on the same timestamp.

## Classify failures before retrying

| Failure type | Example | Handling method |
|---|---|---|
| Transient failure | Network jitter or temporary 503 | Bounded exponential backoff with jitter |
| Rate limiting or overload | Downstream 429 or a full connection pool | Respect `Retry-After`, reduce concurrency and limit retries |
| Permanent business failure | Invalid transition or nonexistent account | Record the final result or compensate; do not retry unchanged input. |
| Poison message | Malformed payload or missing required fields | Quarantine it in a dead-letter queue and replay only after repair |
| Unknown outcome | A provider call times out after a possible success | Query the original operation. Retry only if the provider enforces the same idempotency key. |

With full jitter, choose the delay for retry $n$ uniformly within a capped exponential window:

$$
D_n \sim U(0, \min(C, B \times 2^n))
$$

Here $B$ is the initial window, $C$ is the cap and $n$ starts at zero. Jitter spreads retries over time. Limit attempts per message, total elapsed time and aggregate retry traffic to avoid another overload spike.

## When to acknowledge a message

- **Before processing:** a crash can lose work. Reserve this for explicitly disposable data.
- **After commit:** a lost acknowledgment can trigger redelivery. Make consumption idempotent.
- **In batches:** acknowledge only durable progress. Do not advance a cumulative offset past an unresolved record.

Renew a claim if work may outlast the visibility timeout. Renewal cannot rule out concurrent attempts: a paused worker may resume after losing its lease. Use idempotent effects and fence stale writes at the destination.

## Dead-letter queues and safe replay

A dead-letter queue (DLQ) isolates malformed messages and work that exhausted its retry budget. Retain enough information to investigate and replay each message:

- Original topic, partition and offset;
- Event ID, entity ID, schema version and trace ID;
- Error classification, last error, number of attempts and time;
- The original payload or an access-controlled reference to it.

Assign an owner, alerts and a retention policy. Fix the root cause before replaying. Start with small rate-limited batches and verify effects and downstream capacity.

With strict ordering, skipping a poison message can invalidate later work. Pause the affected entity or partition until the gap is resolved, even if that reduces throughput.

## Backpressure and backlog drain time

Queue depth hides differences in task cost. Monitor oldest message age, estimated drain time and end-to-end visibility delay.

Assuming that the current backlog is $B$, the production rate is $\lambda$, the consumption capacity is $\mu$, and $\mu > \lambda$, the rough clearing time is:

$$
T_{drain} \approx \frac{B}{\mu-\lambda}
$$

With 600,000 queued items, 2,000 arrivals/s and 5,000 completions/s, net capacity is 3,000 items/s. Draining takes 200 seconds, not 120, because new work keeps arriving.

Combine the following controls:

1. Bound concurrency, batch size and unacknowledged messages per consumer;
2. Scale workers using lag, CPU and downstream capacity, not just queue length;
3. Schedule fairly across tenants and task types to prevent starvation;
4. Coalesce redundant refreshes only when a newer snapshot supersedes older ones;
5. Sample or defer low-value events only if allowed. Never silently discard required facts;
6. Rate-limit or reject new work before storage fills.

Adding workers stops helping when partition parallelism or database write capacity becomes the bottleneck.

## Resource allocation during backlog recovery

New arrivals, retries, replay and backfill compete for the same capacity. An illustrative allocation is:

- 70% capacity to handle new online traffic;
- 20% clearing normal backlog;
- 10% for replay or backfill.

Reserve enough capacity for live traffic during recovery. Give large backfills independent rate limits and resumable checkpoints.

## End-to-end observability

A synchronous trace ends before background processing finishes. Measure each stage separately:

| Level | Indicator | Description |
|---|---|---|
| Producer | Publication failures and oldest outbox row age | Are committed events reaching the broker? |
| Broker | Ingress, egress, storage usage and hot partitions | Can the broker sustain the load? |
| Consumer | Lag, oldest message age and p95/p99 processing time | Are workers catching up? |
| Failure recovery | Retry rate, dead-letter backlog and age, replay rate | Are outstanding failures being resolved? |
| Business outcome | p95 and p99 commit-to-visibility latency and discrepancies against the source | Are readers getting the promised result? |

Carry trace and correlation IDs with the event. For a long workflow, use a separate trace per stage and link it to its predecessor and the business operation.

Alert on the user-visible budget. “Oldest high-priority notification exceeds two minutes” is more actionable than “queue depth exceeds 10,000.” A depth of 10,000 can be normal during a burst or serious when workers have stalled.

## Operational readiness checklist

- [ ] Redelivery cannot cause a second charge, coupon or other unintended effect.
- [ ] A poison message is isolated or blocks dependent work under an explicit recovery policy.
- [ ] Retries have an error classification, backoff, jitter and a shared budget.
- [ ] Operators can locate the current processing stage by `event_id`.
- [ ] The dead-letter queue has an owner, reason filters and rate-limited replay.
- [ ] Monitoring covers oldest message age and end-to-end visibility delay.
- [ ] A recovery drill shows that workers can catch up without exhausting downstream capacity.
- [ ] A replay or rebuild drill verifies the resulting data.
