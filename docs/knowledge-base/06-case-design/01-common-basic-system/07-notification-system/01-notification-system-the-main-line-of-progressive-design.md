# Notification System: progressive design

For each change, explain:

> Pressure or failure → Why the current solution fails → Minimum new mechanism → Guarantee obtained → Cost and boundary

Assumptions come from the [README](README.md#3-non-functional-assumptions): 10 billion delivery tasks per day, 500,000/s peak, three priority classes, `critical` P99 hand-off within 10 s, preference changes effective within 60 s.

## 1. Requirements and the external contract

Clarify first, in this order, because each answer changes the architecture:

1. **Who calls?** Internal services, not end users. So authentication is service identity plus tenant, and the API can be asynchronous.
2. **What does success mean?** The provider (email relay, SMS aggregator, APNs/FCM) is the last hop we control. We cannot promise the phone displayed it.
3. **Which traffic is urgent?** Security codes and fraud alerts expire in minutes; marketing does not. This creates priority classes.
4. **Who owns consent?** The user. Consent can change between request and send.

The contract:

```text
POST /v1/notifications
  { tenant, category, priority, template_id, variables,
    audience: {user_ids[] | segment_id}, channels[], send_at?, expires_at?,
    idempotency_key }
→ 202  request_id
→ 409  idempotency key conflict
→ 400 / 403 / 429  invalid request, forbidden or rate limited

DELETE /v1/notifications/{request_id}   cancel unsent tasks (best effort)
GET    /v1/notifications/{request_id}   aggregate status
GET    /v1/notifications/{request_id}/users/{user_id}  per-channel status
```

`202` means durable acceptance, not delivery. Replaying the same tenant key and body returns the original request ID. Reusing it with different content returns `409`.

What each status proves:

| Status | Proves | Does not prove |
|---|---|---|
| `202 Accepted` | Request is durable and will be processed | Anything was sent |
| `SENT` | A provider accepted the hand-off and returned a message ID | The user received it |
| `DELIVERED` | Receipt said delivered (email accepted by recipient MX, SMS carrier delivery receipt, push: only if the app reports a client-side receipt — APNs/FCM acceptance alone is `SENT`) | The user read it |
| `SUPPRESSED` | Preference, opt-out or frequency cap blocked it | An error happened |
| `EXPIRED` | `expires_at` passed before a successful hand-off | Provider was down (could be backlog) |
| `DEAD` | Retries exhausted; moved to DLQ | Permanent invalidity (could be outage) |

Note that push "delivered" semantics are weak: APNs and FCM accepting a message does not mean the device was online, so without an app-side receipt push tasks stay `SENT`. Interviewers like candidates who say this explicitly.

## 2. Back-of-the-envelope estimates that change decisions

| Quantity | Estimate | Decision it drives |
|---|---|---|
| Delivery tasks | 10 B/day ≈ 115 k/s average, 500 k/s peak | Must be horizontally partitioned queues; one database queue table cannot absorb 500 k writes/s plus state updates |
| API requests | Most tasks come from fan-out: assume 5 k requests/s carrying user lists or segments | The accept path is small; the fan-out path is the heavy one |
| Task record | ~300 B status row (IDs, channel, status, timestamps, provider message ID) | 10 B × 300 B ≈ 3 TB/day; 30 days ≈ 90 TB of status → wide-column / sharded store with TTL, not one relational table |
| Task writes | At least 3 writes per send (queued, claimed, outcome), plus receipts and retries | At least 1.5 M writes/s at peak: partition claims by task ID; update reporting views asynchronously. Push adds one send per extra device: at 1.5 devices per push user, total sends grow by 30% |
| SMS | 2% × 10 B = 200 M/day; at USD 0.005–0.05 each, cost is USD 1–10 million/day | Cost, not compute, bounds SMS; deduplication and frequency caps control spend |
| Provider limits | Each provider account typically allows thousands to tens of thousands of requests/s per channel | Provider throughput, not our workers, is the bottleneck; we need a per-provider token bucket and multiple providers/accounts |
| `critical` share | Say 1% of tasks, ~5 k/s at peak | Small enough to reserve dedicated capacity cheaply |
| Dispatcher worker | A provider HTTP call takes 50–300 ms; with async I/O one worker handles ~1–2 k in-flight calls | 500 k/s × 0.2 s ≈ 100 k in flight → on the order of 100 dispatcher processes; compute is cheap |

The conclusion is: **the system is bounded by external providers and by state writes, not CPU**. That pushes the design towards queues that absorb bursts, isolation so that bursts do not starve urgent traffic, and a status store designed for high write volume.

The same bottleneck can appear at a smaller scale: 16 M tasks/day is only about 185/s on average. A campaign adding 30 k/s to a channel capped at 10 k/s creates at least 1.2 M queued tasks in one minute. More dispatchers cannot drain that backlog until arrivals fall below the provider limit.

## 3. Minimal design: synchronous send inside the caller

```mermaid
sequenceDiagram
    participant Order as Order service
    participant NS as Notification library
    participant P as Email provider
    Order->>NS: send(user, template)
    NS->>P: HTTP send
    P-->>NS: 200 message_id
    NS-->>Order: ok
```

It works for one service and one channel. It breaks under three pressures:

- **Coupling of latency and availability.** A provider at P99 3 s or down makes checkout slow or failing. The business event (order paid) should not depend on an email relay.
- **No retry owner.** If the caller crashes after the provider accepted but before recording it, nobody knows whether to resend.
- **Every team reimplements** templates, preferences, provider credentials and opt-out handling; consent compliance becomes inconsistent.

## 4. Pressure: decouple accept from delivery

### Mechanism

A shared Notification API validates, stores the request durably and returns `202`. Delivery happens asynchronously from a durable queue.

```mermaid
flowchart TB
    Caller --> API["Notification API"]
    API -->|1 insert request| DB[("Request store")]
    API -->|2 enqueue| Q[("Durable queue")]
    API -->|3 202| Caller
    Q --> W["Workers"]
    W --> Prov["Providers"]
```

### Failure window: the dual write

Writing the request and publishing a message span two systems. If the API inserts and crashes before enqueueing, the request is durable but never processed; if it enqueues first and the insert fails, a worker processes a request nobody can query.

Options:

- **Outbox:** write the request and an outbox row in the same database transaction; a relay publishes outbox rows to the queue. See [reliable event publishing](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md).
- **Queue as the record:** make the durable log (for example Kafka with replication factor 3 and `acks=all`) the source of truth for acceptance; the request store becomes a derived view written by a consumer. This removes the dual write but makes "query by request ID immediately after 202" eventually consistent.

This case chooses the outbox for single requests (callers often check status immediately) and accepts that the relay adds tens of milliseconds. A `202` confirms durable acceptance. The relay can enqueue eligible work when the broker recovers; monitor the age of pending rows.

**Callers must also use an outbox.** If the order service publishes "send receipt" after committing the order, it has the same dual-write problem one level up. The notification system can only promise durability after its own `202`.

### Cost and boundary

Callers lose synchronous "sent" knowledge; they must accept `202` semantics and query status or subscribe to status events. The system now owns retries, which forces the next step.

## 5. Pressure: duplicates

Duplicates arrive from three places:

1. **Caller retries:** the caller timed out waiting for `202` and resends.
2. **Queue redelivery:** a worker crashed after the provider call but before acknowledging the message; at-least-once queues redeliver.
3. **Provider ambiguity:** the provider call timed out; the provider may or may not have sent it.

### Mechanism

- **Request-level idempotency key.** `(tenant, idempotency_key)` has a unique constraint in the request store with a retention window (for example 24 h). A repeat returns the original `request_id`. If the body differs, return `409` with a mismatch error; never silently accept a different payload under the same key.
- **Deterministic task ID.** `task_id = hash(request_id, user_id, channel)`. Fan-out may be re-run after a crash; it produces the same task IDs.
- **One send record per device for push.** A user can have several devices, and one send can succeed while another fails. Under the push task, keep one record per registered device, `send_id = hash(task_id, device_id)`, with its own state, lease, attempts and provider message ID. Retry only the device that failed. Email, SMS and in-app need one record per task.
- **Task state check before send.** The dispatcher performs a conditional transition `QUEUED → SENDING` (compare-and-set on the task row, or on the device record for push, with a lease expiry). Only the lease holder calls the provider; a `SENT` record is skipped.
- **Provider-side idempotency where it exists.** Some providers accept a client reference or idempotency header; pass `task_id` (`send_id` for push). Where they do not, the window between "provider accepted" and "we recorded `SENT`" can still produce a duplicate.

### Invariant and honest boundary

Within the dedup window, at most one recorded successful hand-off per task, or per device for a push task. We **cannot** promise zero duplicates at the user's device: a provider timeout followed by a retry may send twice. The design picks the side per category: for OTP codes, a duplicate is harmless and a miss is harmful, so retry; for a "you were charged" SMS, prefer one retry at most and rely on the receipt to reconcile. Details in [Delivery state machine and deduplication](optional/optional-delivery-state-machine-and-deduplication.md).

A frequency cap addresses a different problem: two **different** campaigns can both be valid yet contact the same user too often. For one marketing push per four hours, atomically reserve `(tenant, user, category, channel)` for four hours at dispatch. Record the winning `task_id` so its retries reuse the reservation rather than suppressing themselves. All device sends of one push task share this reservation: a user with three devices uses the cap once. See [message idempotency and deduplication](../../../02-core-concepts/06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md).

## 6. Pressure: a campaign delays security codes

### What fails

Marketing submits a 20-million-user campaign at 09:00. With one FIFO queue, a 2FA code submitted at 09:00:01 waits behind the 19.5 million tasks still queued. At 500 k/s that is 39 s in the best case; with SMS provider limits of a few thousand per second it is hours. The `critical` 10 s target is broken by a perfectly healthy system.

### Mechanism: priority bulkheads

Separate everything that can be exhausted, per priority class, starting at the intake:

```mermaid
flowchart TB
    IC[("critical intake")] --> FC["critical fan-out"] --> QC[("critical queues")]
    IT[("transactional intake")] --> FT["transactional fan-out"] --> QT[("transactional queues")]
    IB[("bulk intake")] --> FB["bulk planning and fan-out"] --> QB[("bulk queues")]
    QC --> DC["critical dispatchers"]
    QT --> DT["transactional dispatchers"]
    QB --> DB["bulk dispatchers"]
    DC --> RL["Provider token buckets with reserved share"]
    DT --> RL
    DB --> RL
```

- **Separate intake and fan-out** per priority. If all requests share one intake queue and one fan-out pool, an OTP waits while the workers expand a campaign, before it reaches any `critical` queue. An OTP has one user, so it also skips the bulk planner.
- **Separate queues** (topics or partitions) per channel × priority, so backlog in one never blocks the head of another.
- **Separate worker pools** so `bulk` cannot occupy all dispatcher concurrency.
- **Reserved provider capacity.** The provider limit is shared, so split the token bucket: for example, `critical` may use up to 100% but has a guaranteed 20%; `bulk` may only use what is left after reservations. Rejecting `bulk` locally is better than letting the provider return 429 for everyone. See [Rate Limiter](../04-rate-limiter/README.md).
- **Optionally separate provider accounts** (a dedicated SMS sender ID or account for OTP) so that the provider itself does not throttle urgent traffic because of our campaign.

Strict priority scheduling across one shared queue is an alternative, but it starves `bulk` under sustained `critical` load and still shares partitions and consumer offsets. Physical separation is simpler to reason about.

### Guarantee and cost

`critical` latency depends only on `critical` load and provider health. Cost: more queues and pools to operate, and reserved capacity sits idle on quiet days. Tenant isolation within `bulk` (one tenant's campaign should not starve another's) uses per-tenant quotas at accept time and weighted fair dequeueing; that is enough here.

## 7. Pressure: large-audience fan-out

### What fails

A request with `segment_id` of 20 M users cannot be expanded inside the API call (minutes of work) or by one worker (one crash restarts everything, and memory holds 20 M IDs).

### Mechanism: staged fan-out

1. The API stores the request with `segment_id` and returns `202`.
2. A **planner** reads segment metadata and splits it into chunks, for example 10,000 users each → 2,000 chunk jobs, each `(request_id, segment_id, chunk_no)`.
3. **Fan-out workers** process chunks: read user IDs, batch-load preferences and contacts, compute deterministic task IDs, write tasks to channel × priority queues (one message per device for push), mark the chunk done.
4. A chunk re-run after a crash regenerates the same task IDs; the dispatcher's state check removes duplicates.

At 500 k tasks/s peak and 10 k users per chunk, about 50 chunks/s complete; preference lookups must be batched (multi-get of 10 k keys) from a cache, not 10 k individual database reads.

Also **pace bulk fan-out deliberately**. A campaign should be released at a rate the providers and the downstream (app servers hit by users opening the push) can absorb. "Send 20 M pushes in 40 s" can create a self-inflicted traffic spike on the product's own backend. Pacing is a tenant-configurable rate on the planner.

See [fan-out and aggregation](../../../05-general-design-patterns/05-fan-out-and-aggregation/README.md) and [long-running task submission](../../../05-general-design-patterns/04-long-running-task-submission-and-execution/README.md).

## 8. Pressure: preferences change after accept

### What fails

The user opts out of marketing at 09:05; the campaign's chunk for that user is processed at 09:30. If preferences were checked only at fan-out time (09:00), the user is messaged after opting out, which is a compliance problem (for example unsubscribe laws for email and SMS) and a trust problem.

### Mechanism

- Check preferences **at fan-out** to avoid creating useless tasks (cheap filter).
- Re-check **at dispatch**, immediately before the provider call, against a preference cache with bounded staleness.
- Commit preferences and a change event through an outbox. Invalidate dispatcher caches on delivery. Bound freshness from the authoritative read time, not the later fill time. At dispatch, if the preference snapshot could be older than 60 s, refresh it or defer the send. A 60 s TTL alone cannot prevent a late stale fill. See [cache read path](../../../05-general-design-patterns/01-cache-read-path/README.md).
- Global suppression lists (hard bounces, carrier STOP replies, invalid device tokens returned by APNs/FCM) are checked at dispatch too. The receipt ingester feeds bounces and STOP replies; the dispatcher adds invalid tokens from the send response.
- Quiet hours: reschedule `bulk` for the end of the user’s local quiet window and re-check expiry and consent then. `critical` messages bypass quiet hours only where policy allows.

If preferences cannot be verified, defer marketing messages. A user-requested security code may proceed only if its category has independent authorization and no required suppression check is missing. Priority alone never overrides consent.

## 9. Pressure: provider throttling and outages

### What fails

The SMS provider returns 429 at 3,000/s or has a regional outage. Naive retries amplify load, workers block on timeouts, queues back up, and `critical` traffic on that channel stops.

### Mechanism

- **Per-provider token bucket** set below the contractual limit; dispatchers acquire tokens before calling.
- **Timeouts and bounded retries** with exponential backoff and jitter, and only for retryable errors (timeout, 5xx, 429). Permanent errors (invalid number, unregistered device token, hard bounce) go straight to a terminal status and update the suppression list.
- **Circuit breaker per provider and region.** When error rate passes a threshold, stop calling for a cool-down window and probe with a small share. See [bulkheads and circuit breakers](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md).
- **Failover within a channel** to a second provider (two email relays, two SMS aggregators). Push has no alternative provider for a given platform: iOS devices are reachable only through APNs. The fallback there is a different channel (SMS for a `critical` code), which is a product decision declared per category.
- **Retries go back to a delay queue**, not a sleeping worker, so a stuck provider does not hold worker capacity.
- **Expiry and DLQ.** A task past `expires_at` becomes `EXPIRED`; a task past max attempts becomes `DEAD` in the DLQ with the last error, replayable after the incident.

If provider A times out, it may already have sent the message. Reuse its idempotency key for retries at A when supported. Provider B cannot deduplicate against A. For `critical`, fail over immediately and accept a possible duplicate. For other traffic, reconcile the outcome and switch only after confirming that A did not send. Details in [Provider routing, failover and quotas](optional/optional-provider-routing-failover-and-quotas.md).

### Failure walkthrough: SMS provider A is down for 15 minutes

```mermaid
sequenceDiagram
    participant D as SMS dispatcher
    participant CB as Breaker A
    participant A as Provider A
    participant B as Provider B
    participant DQ as Delay queue
    D->>A: send (timeout 2 s)
    A--xD: timeout
    D->>CB: record failure
    Note over CB: error rate over threshold, open
    D->>B: critical tasks fail over
    D->>DQ: bulk tasks delayed with backoff
    CB->>A: half-open probe after cool-down
    A-->>CB: ok, close
```

User-visible outcome: a healthy B with spare quota can deliver urgent codes, but a timed-out call to A may also succeed; marketing SMS is late by the outage duration, or expires if its window is short. Recovery: drain delay queue at a controlled rate, replay DLQ after review.

## 10. Delivery receipts and status

Providers report outcomes asynchronously: email bounces and complaints, SMS carrier delivery receipts. (APNs and FCM normally report an invalid token in the send response, so the dispatcher handles it.) A **receipt ingester** exposes webhooks, verifies signatures, maps `provider_message_id` → `task_id` (or `send_id`; stored at `SENT`), and updates status.

- Receipts may arrive out of order or before our `SENT` write commits. Status transitions are monotonic by rank (`DELIVERED` and `BOUNCED` beat `SENT`; `SENT` never overwrites `DELIVERED`), so order does not matter.
- An early receipt may carry a `provider_message_id` we have not stored yet. Keep it as unmatched and match it again when the `SENT` write arrives, plus a periodic retry for a limited time. If the dispatcher crashed before saving the ID, only a receipt that returns our own reference can be matched.
- Receipts may never arrive. After a timeout the status stays `SENT`; this is truthful.
- Keep the authoritative task row (`task_id`, state, lease, attempts, provider ID; for push, one such record per device) separate from the [derived status view](../../../03-data-and-storage/05-source-of-truth-and-derived-view/README.md). If the view is down, buffer updates in a log and serve stale reports. If the task row cannot be claimed, delay dispatch rather than risk a second send.

Status events are also published to a stream so callers (for example an order service that falls back to SMS when email bounces) can react, instead of polling.

Delivery is not engagement. Where users consent, record a tracking pixel load or link click as a separate asynchronous event keyed by task ID. Image proxies can load pixels automatically and clients can block them, so neither a load nor its absence proves that a person read the message.

## 11. Storage choices

| Data | Access pattern | Choice |
|---|---|---|
| Requests and idempotency keys | Point lookup by request ID and `(tenant, key)`; low write rate | Relational or key-value with unique constraint, sharded by tenant |
| Queues | Append, consume, partitioned, replayable | Durable log (for example Kafka) or managed queue (for example SQS); delay queue for retries |
| Preferences | `(user, category, channel) → enabled, quiet hours, cap` within a tenant | Batch reads from a cache backed by the preference store; invalidate on change |
| Devices | One user may have several `(device_id, platform, token)` registrations; each gets its own push send record | Cache profile lookups; invalidate on token rotation or an unregistered-device response |
| Tasks and status | Conditional claims by task ID; reporting by request ID | Sharded task rows with conditional updates; separate reporting view with a 30-day TTL |
| Templates | Tiny, versioned, read on every task | In-memory snapshot in workers, versioned; a request pins the template version at accept time |

Pinning the template version at accept time avoids a half-campaign rendered with the old template and half with the new one.

## 12. Final architecture and scope

```mermaid
flowchart TB
    Caller --> API["Notification API: authn, quota, validate, idempotency"]
    API --> RS[("Request store + outbox")]
    RS --> Relay["Outbox relay"]
    Relay -->|immediate| UQ[("Critical and transactional intake, one queue each")]
    Relay -->|immediate| BQ[("Bulk intake queue")]
    Relay -->|scheduled| Sch
    Sch["Scheduler for send_at"] --> UQ
    Sch --> BQ
    UQ --> UF["Fan-out workers, one pool per class"]
    BQ --> Plan["Bulk planner: chunk segments, pace"]
    Plan --> BF["Bulk fan-out workers"]
    UF --> PC[("Preference cache")]
    BF --> PC
    UF --> CQ[("Channel x priority queues")]
    BF --> CQ
    CQ --> Disp["Dispatcher pools per priority: render, re-check prefs, CAS lease"]
    Disp --> Limits["Provider limits and breaker"]
    Limits --> Prov["Providers"]
    Disp -->|recheck consent| PC
    Disp --> Sup
    Disp --> DQ[("Delay queue")]
    DQ --> CQ
    Disp --> DLQ[("DLQ")]
    Prov -.webhooks.-> RI["Receipt ingester"]
    Disp --> Tasks[("Task claims and outcomes")]
    Tasks --> ST[("Reporting view")]
    RI --> ST
    RI --> Sup[("Suppression list")]
```

The relay and the scheduler are shared, but a campaign is only one outbox row there; its 20 million tasks appear in the bulk lane. Both publish `critical` rows first.

Scheduled sends: the scheduler is a time-indexed store scanned per minute bucket; cancel marks the request cancelled and dispatchers check it. See the [Job Scheduler](../06-job-scheduler/README.md) case for the mechanics.

Keep the architecture focused on the agreed scope. The remaining questions (multi-region active-active, rich inbox, campaign tooling, per-user ML send-time optimization) do not change the [delivery invariants](README.md#6-core-invariants); they are in the [Parking Lot](PARKING-LOT.md).

## 13. Trade-off summary

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Accept semantics | Async `202` after durable write | Synchronous send | Provider latency and outages must not leak into callers |
| Delivery guarantee | At-least-once + task-level dedup | Exactly-once | External providers make exactly-once impossible; dedup bounds duplicates |
| Isolation | Physical queues and pools per priority from the intake on, reserved provider share | One queue with priority field | Backlog and consumer lag cannot block urgent work |
| Preference check | Fan-out filter + dispatch re-check | Accept-time only | Consent can change during long campaigns |
| Retry location | Delay queue | In-worker sleep | Stuck providers must not hold worker capacity |
| Status | Derived, asynchronous, monotonic | Synchronous on send path | Status store outage must not stop delivery |

## 14. Verification signals

- Per class: accept-to-hand-off latency P99, queue age of the oldest message.
- Per provider: success rate, 429 rate, breaker state, token bucket utilization.
- Correlate distinct provider hand-off IDs per task with duplicate complaints. A single `SENT` state cannot reveal every duplicate. Count marketing sends more than 60 seconds after opt-out separately from successful suppressions.
- Failure drills: kill a dispatcher mid-batch; block a provider; inject a 20 M campaign while measuring OTP latency.
