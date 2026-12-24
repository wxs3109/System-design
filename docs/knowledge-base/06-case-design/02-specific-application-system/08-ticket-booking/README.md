# Design a Ticket Booking System

This case trains how to start from "one database row per seat, update it when someone buys" and let on-sale bursts, contention on the same seats, payment uncertainty, bots and partial failures force the next mechanisms: conditional updates with seat holds and TTL, an idempotent order state machine, a waiting room that admits buyers at the rate the inventory core can serve, reconciliation with the payment provider, and read/write isolation. It does not rebuild any specific ticketing product.

The default learning path has three documents:

1. This article: case portrait, scope, external semantics, architecture map and completion conditions.
2. [Progressive Design Mainline](01-ticket-booking-progressive-design-mainline.md): from a seat table to an on-sale-ready booking system.
3. [Review and Practice](02-ticket-booking-review-and-practice.md): 45-minute walkthrough, follow-ups, mistakes, variations and self-checks.

For optional topics, see [further practice](#further-practice). Dynamic pricing, resale marketplace and multi-region active-active stay in the [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#2-functional-scope); [Service targets](#3-non-functional-assumptions) |
| Estimation | [Normal traffic and on-sale bursts](01-ticket-booking-progressive-design-mainline.md#2-estimates-that-change-decisions) |
| API and Data Model | [Holds, seats and orders](01-ticket-booking-progressive-design-mainline.md#3-api-and-data-model) |
| High-Level Architecture | [Waiting room and inventory](#6-target-architecture-map) |
| Deep Dive | [Seat contention](01-ticket-booking-progressive-design-mainline.md#5-pressure-concurrent-buyers-on-the-same-seat); [Payment versus expiry](01-ticket-booking-progressive-design-mainline.md#7-pressure-payment-is-remote-slow-and-sometimes-unknown) |
| Trade-offs and Extensions | [Booking trade-offs](01-ticket-booking-progressive-design-mainline.md#13-trade-offs-and-where-to-stop); [Variations](02-ticket-booking-review-and-practice.md#4-variations) |

## 1. Case portrait

| Dimension | Focus |
|---|---|
| Primary archetype | Scarce-resource Transaction (Specific Application System) |
| Core invariants | The same seat cannot be successfully sold twice; Hold, Order, Payment and Ticket evolve only through valid state transitions |
| Quality-attribute priority | Correctness → Fairness → Peak availability → Latency |
| Traffic / data shape | Extreme bursts at on-sale time; a few events form hot spots; reads ≫ writes; writes concentrate on a few thousand seats of one event |
| Failure strategy | Fail-closed when inventory cannot be confirmed; holds have explicit TTL; unknown payment status goes to Pending and is queried and reconciled, never blindly retried |
| Security boundaries | Bots, scalpers, account takeover, payment data (tokenized, out of our scope), PII, auditable queue fairness |
| Key patterns | Waiting Room, Conditional Update, Hold with TTL, Idempotency key, State Machine, Saga, Reconciliation, CQRS-style read model |

## 2. Functional scope

Core functions:

- Browse and search events; view the seat map with availability.
- Select seats (reserved seating) or a quantity (general admission), and hold them.
- Pay through an external payment provider; issue tickets.
- Cancel and refund according to event policy.
- Admit buyers through a waiting room for high-demand on-sales, with per-account purchase limits.

Out of scope:

- The payment provider's internal ledger; we design our side of the call, callbacks, idempotency and reconciliation.
- Dynamic pricing, resale/transfer marketplace, venue management tooling.
- Ticket scanning at the gate (offline validation of signed tickets is mentioned only as a boundary).
- Multi-region active-active inventory writes.

## 3. Non-functional assumptions

| Item | Assumption |
|---|---|
| Catalog | ~100,000 events on sale at once, venues up to 80,000 seats |
| Normal load | ~1,200 reads/s on average, ~5,000 reads/s at the daily peak; ~200 orders/min on average |
| Hot on-sale | 2,000,000 users arrive within minutes for one 50,000-seat stadium show; seat-map and availability reads peak at 1,000,000 QPS; hold attempts would be ~100,000/s without control |
| Admission | The waiting room admits ~2,000 buyers/minute into seat selection for that event (tunable) |
| Hold | TTL 5 minutes (example); expired seats return to sale within 30 s |
| Latency | Hold result P99 < 1 s; search and availability may be stale by a few seconds |
| Correctness | Zero double sales under any concurrency, retry or failover |
| Payment | P99 confirmation within 10 s; unknown outcomes resolved by query/reconciliation within minutes |
| Availability | 99.95% for booking; during the on-sale, the waiting room stays up even if booking is degraded |

## 4. External semantics

```text
Hold(event, seats[] | qty, idempotency_key)
  → HELD(hold_id, expires_at) | UNAVAILABLE(seats) | RETRY_LATER
CreateOrder(hold_id, idempotency_key)
  → order_id (PENDING_PAYMENT)
Pay(order_id, payment_token, idempotency_key)
  → CONFIRMED | PAYMENT_PENDING | FAILED
GetOrder(order_id)
  → state, tickets[] when ISSUED
```

- `HELD`: these seats are reserved for this buyer until `expires_at`; no one else can hold or buy them.
- `UNAVAILABLE`: no seat was changed; the buyer picks others. Holding multiple seats is all-or-nothing.
- `RETRY_LATER`: inventory could not be confirmed (overload or dependency failure); nothing was held.
- `PAYMENT_PENDING`: the payment outcome is unknown; the system will resolve it. The client must not pay again.

## 5. Core invariants

1. A seat is in exactly one of `AVAILABLE`, `HELD(hold_id, expiry)`, `SOLD(order_id)` at any moment; transitions are conditional on the previous state.
2. At most one successful sale per seat per event, ever.
3. An expired hold cannot authorize a sale. A late payment requires a fresh conditional acquisition of every seat; otherwise void or refund. Issue tickets only after capture and seat assignment both succeed.
4. Every external side effect (charge, refund, ticket issue) is keyed by an idempotency key, so retries do not duplicate it.
5. Every captured payment ends as either issued tickets or a refund; reconciliation proves no money is left without an outcome.
6. Admission order and purchase limits are enforced server-side and auditable.

## 6. Target architecture map

```mermaid
flowchart TD
    U[Buyer] --> CDN[CDN / static event pages]
    U --> WR[Waiting Room]
    WR -->|admission token| GW[API Gateway: auth, bot checks, rate limits]
    GW --> RM[Read model: event, seat-map availability cache]
    GW --> INV[Inventory Service: holds, conditional updates]
    INV --> DB[(Inventory DB: sharded by event)]
    GW --> ORD[Order Service: state machine]
    ORD --> ODB[(Order DB + outbox)]
    ORD --> PAY[Payment Provider]
    PAY -->|webhook| ORD
    ORD -->|Confirm seats| INV
    INV -->|Inventory changes| Bus[Event bus]
    ODB -->|Outbox relay| Bus
    Bus -->|Confirmed orders| TIX[Ticket issuer]
    Bus --> RM
    Exp[Hold expiry worker] --> INV
    Rec[Reconciliation job] --> ORD
    Rec --> PAY
```

What justifies each part of the design?

| Pressure | Mechanism |
|---|---|
| Two buyers buy the same seat | Conditional update (CAS) on seat state |
| Buyers need time to pay; seats sit locked forever when they leave | Hold with TTL and expiry |
| Payment timeouts and duplicate clicks | Order state machine, idempotency keys, Pending + query, reconciliation |
| 1M QPS reads on one event | Read model + CDN, stale-tolerant availability |
| 100k/s hold attempts on 50k seats | Waiting room admits at core capacity |
| Bots and scalpers | Identity checks, purchase limits, queue audit |
| Inventory node fails mid on-sale | Fail-closed, replicated primary, hold reconciliation |

## 7. Core topics and links

- Conditional updates and isolation: [Concurrent Update and Isolation Level](../../../02-core-concepts/09-concurrency-control-and-distributed-transactions/01-concurrent-update-and-isolation-level.md), [Optimistic Lock, Pessimistic Lock and Lease](../../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md).
- State machine, compensation and reconciliation: [State Machine, Compensation and Reconciliation](../../../02-core-concepts/09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md), [Saga and Business Workflow](../../../05-general-design-patterns/06-saga-and-business-workflow/README.md).
- Idempotent external calls: [Idempotent API and External Side Effect](../../../02-core-concepts/06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md), [DLQ, Replay, Reconciliation and Verification](../../../02-core-concepts/06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md).
- Overload and admission: [Queueing, Backpressure and Overload Protection](../../../02-core-concepts/02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md).
- Read scaling: [Read Scaling and Derived Read Model](../../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md), [CDN and Edge Delivery](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md).
- Hot partitions: [Hotspot and Cross-Shard Operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md).

## 8. Completion standards

Without the documents, you can:

- Derive the architecture from a seat table, naming the pressure behind each component.
- Write the conditional update that makes a hold atomic, including multi-seat holds.
- Explain what happens when payment succeeds after the hold expired.
- Explain why the waiting room admits by capacity, and how its fairness is audited.
- Size the hot on-sale: reads, holds, admission rate and how long the queue lasts.
- Walk through a payment timeout without double charging.
- State what the system does when inventory cannot be confirmed.

## Further practice

[Payment State Machine and Reconciliation](optional/optional-payment-state-machine-and-reconciliation.md), [Waiting Room and Fairness](optional/optional-waiting-room-and-fairness.md). See also the [case review](REVIEW.md) and [deferred design questions](PARKING-LOT.md).
