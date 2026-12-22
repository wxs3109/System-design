# Design a Notification System

This case trains how to start from "an API that calls an email provider" and let durable acceptance, priority isolation, preference checks, idempotent fan-out, provider rate limits and failover emerge from real pressure. It is a shared basic system: many product teams (orders, security, marketing, social) call it, and none of them should have to know which provider delivered the message.

The default learning path has three documents:

1. This article: scope, contract, assumptions, architecture map and completion conditions.
2. [Progressive Design Mainline](01-notification-system-the-main-line-of-progressive-design.md): from a synchronous send call to a multi-channel, priority-isolated delivery pipeline.
3. [Review and Practice](02-notification-system-review-and-practice.md): a 45-minute interview walkthrough, follow-ups, mistakes and self-checks.

Deep dives are optional: [Delivery state machine and deduplication](optional/optional-delivery-state-machine-and-deduplication.md) and [Provider routing, failover and quotas](optional/optional-provider-routing-failover-and-quotas.md). Multi-region active-active, a campaign product and rich in-app inbox features stay in the [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#2-functional-scope); [Service targets](#3-non-functional-assumptions) |
| Estimation | [Fan-out and provider limits](01-notification-system-the-main-line-of-progressive-design.md#2-back-of-the-envelope-estimates-that-change-decisions) |
| API and Data Model | [Request and status](01-notification-system-the-main-line-of-progressive-design.md#1-requirements-and-the-external-contract); [Delivery model](#4-core-model) |
| High-Level Architecture | [Channels and priorities](#5-target-architecture-map) |
| Deep Dive | [Duplicate sends](01-notification-system-the-main-line-of-progressive-design.md#5-pressure-duplicates); [Consent at dispatch](01-notification-system-the-main-line-of-progressive-design.md#8-pressure-preferences-change-after-accept); [Receipts](01-notification-system-the-main-line-of-progressive-design.md#10-delivery-receipts-and-status) |
| Trade-offs and Extensions | [Delivery and isolation choices](01-notification-system-the-main-line-of-progressive-design.md#13-trade-off-summary) |

## 1. Case portrait

| Dimension | Agreement in this case |
|---|---|
| Primary archetype | Asynchronous fan-out and delivery pipeline to unreliable external side effects |
| Core invariants | An accepted notification is never silently lost; opt-out and authorization are checked at send time, not only at accept time; retries never create unbounded duplicates of one business notification; every attempt has a traceable final status |
| Quality-attribute priority | Correctness of consent (opt-out, quiet hours) → durability after accept → latency of security and transactional traffic → throughput of bulk traffic → cost |
| Traffic / data shape | Write-heavy, bursty (campaigns, incidents), 1 request may fan out to N users × M channels; external providers are the bottleneck, not internal compute |
| Failure strategy | Durable queue after accept; per-provider circuit breaker, backoff and failover within a channel; dead-letter queue (DLQ) for terminal failures; bulk traffic is shed or delayed first |
| Security boundaries | Only authenticated tenant services may send; template variables are escaped; recipient contact data (email, phone, device token) is PII with limited access and retention; no message content in logs |
| Key patterns | Durable queue, priority bulkheads, idempotency key, outbox, rate limiting per provider, circuit breaker, DLQ and replay, delivery-receipt callbacks |

## 2. Functional scope

Core functions:

- `Send` a templated notification to one user, a list of users, or a precomputed audience segment, on one or more channels: email, SMS, mobile push and in-app.
- Schedule a notification for later and cancel it before it is dispatched.
- Apply user preferences: per-category opt-out, channel preference, quiet hours, frequency caps.
- Deduplicate by a caller-supplied idempotency key.
- Track and query delivery status per (notification, user, channel); ingest provider delivery receipts.

Out of scope:

- End-to-end guaranteed delivery to the device. Providers (email relays, SMS aggregators, APNs, FCM) only give best-effort receipts. The system guarantees a traceable attempt and a recorded final status.
- Marketing campaign authoring, A/B testing and audience building (the system consumes a ready segment ID).
- A full in-app inbox product (threads, read sync across devices, search).
- Building our own SMTP relay or SMS carrier connectivity.
- Exactly-once delivery to the end user; the contract is at-least-once with deduplication windows.

## 3. Non-functional assumptions

| Item | Assumption |
|---|---|
| Daily volume | About 10 billion delivery tasks per day (user × channel), average ~115,000/s |
| Peak | 500,000 delivery tasks/s for minutes (campaign or incident fan-out), about 4× average |
| Channel mix | Push 60%, in-app 25%, email 13%, SMS 2% |
| Priority classes | `critical` (security codes, fraud alerts), `transactional` (order, payment), `bulk` (marketing, digests) |
| Latency | 99% of `critical` handed to an available provider within 10 s of accept; `transactional` within 60 s; `bulk` may queue for minutes to hours |
| Durability | After the API returns `202 Accepted`, the request survives the loss of any single node or availability zone |
| Preference freshness | Opt-out and preference changes affect unsent notifications within 60 s |
| Availability | Accept API 99.99%; delivery availability bounded by providers, mitigated by failover |
| Isolation | Quotas, cost budgets and backpressure per tenant, channel and provider; `bulk` must never delay `critical` |
| Retention | Delivery status 30 days hot, aggregated metrics longer; content bodies not retained after send |

These numbers drive reasoning, not a product SLA.

## 4. Core model

| Concept | Meaning |
|---|---|
| Notification request | What the caller submitted: tenant, category, template, variables, audience, channels, priority, idempotency key, optional send time |
| Delivery task | One (request, user, channel) unit of work; the unit of queueing, retry and status |
| Preference | Per user and category: allowed channels, opt-out, quiet hours, frequency cap |
| Contact | Email address, phone number, device tokens; owned by the user profile service |
| Attempt | One call to one provider for one task, with result and provider message ID |
| Final status | `SENT` (accepted by provider), `DELIVERED` / `BOUNCED` / `FAILED` (receipt), `SUPPRESSED` (preference), `EXPIRED`, `CANCELLED`, `DEAD` |

## 5. Target architecture map

```mermaid
flowchart LR
    Svc[Caller services] --> API[Notification API]
    API --> DB[(Request store and outbox)]
    DB -->|Relay| Q[(Durable queue by priority)]
    Sched[Scheduler] --> Q
    Q --> Fan[Fan-out workers]
    Fan --> Pref[Preference and contact lookup]
    Fan --> TQ[(Task queues per channel x priority)]
    TQ --> Disp[Channel dispatchers]
    Disp --> RL[Provider rate limiter and breaker]
    RL --> P1[Provider A]
    RL --> P2[Provider B]
    P1 -.receipt webhook.-> Rcpt[Receipt ingester]
    P2 -.receipt webhook.-> Rcpt
    Disp --> Tasks[(Task claims and outcomes)]
    Tasks --> Status[(Reporting view)]
    Rcpt --> Status
    Disp --> DLQ[(DLQ)]
```

It must be re-derivable along the pressure chain:

```text
Synchronous send inside the caller
→ caller latency and provider outages leak into business flows
→ accept-then-queue with durable request
→ duplicates from caller retries and worker crashes
→ idempotency key and per-task dedup
→ bulk campaigns delay security codes
→ priority bulkheads and per-class queues
→ provider throttles and outages
→ per-provider rate limit, breaker, failover, DLQ
→ preferences changed after accept
→ send-time preference check
→ one request fans out to millions
→ staged fan-out by segment shard
```

## 6. Core invariants

1. A request acknowledged with `202` is durably stored before the acknowledgement.
2. Each (request, user, channel) task has a stable task ID; at most one successful provider hand-off is recorded per task within the dedup window.
3. Opt-out, block and authorization are evaluated as close to the provider call as possible; a retry re-evaluates them.
4. `critical` traffic never waits behind `bulk` traffic for queue, worker or provider capacity.
5. Every task ends in exactly one terminal status, and a task past its expiry is not sent (a 2FA code after 10 minutes is harmful, not late).
6. The system never retries a provider call faster than that provider's declared limit.

## 7. Core topics

- Accept/dispatch split, durable queues and the success boundary.
- Idempotency key, task identity and duplicates across retries.
- Priority isolation (bulkheads), backpressure and load shedding.
- Preferences, quiet hours, frequency caps and consent freshness.
- Provider abstraction: rate limits, circuit breaking, failover, cost.
- Delivery receipts, status model and DLQ replay.
- Large audience fan-out.

## 8. Completion standards

Without the documents, you can:

- Draw the architecture in five minutes and explain why each component exists.
- Trace one `critical` OTP and one 20-million-user campaign end to end.
- Explain where duplicates come from and which ones you can and cannot remove.
- Explain what `202 Accepted`, `SENT` and `DELIVERED` each prove.
- Size queues and dispatchers from the numbers above and identify the provider as the bottleneck.
- Handle a provider outage and an opt-out that arrives mid-campaign.

## 9. Links

- [Asynchronous boundaries](../../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/README.md) and [reliable delivery](../../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md)
- [Idempotent APIs and external side effects](../../../02-core-concepts/06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md), [DLQ and replay](../../../02-core-concepts/06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md)
- [Bulkheads and circuit breakers](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md)
- [Task queues and pub/sub](../../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md), [reliable event publishing](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md), [fan-out and aggregation](../../../05-general-design-patterns/05-fan-out-and-aggregation/README.md)
- Related case: [Rate Limiter](../04-rate-limiter/README.md), [Job Scheduler](../06-job-scheduler/README.md)

## 10. Directory

```text
README.md
01-notification-system-the-main-line-of-progressive-design.md
02-notification-system-review-and-practice.md
optional/
  optional-delivery-state-machine-and-deduplication.md
  optional-provider-routing-failover-and-quotas.md
PARKING-LOT.md
REVIEW.md
```
