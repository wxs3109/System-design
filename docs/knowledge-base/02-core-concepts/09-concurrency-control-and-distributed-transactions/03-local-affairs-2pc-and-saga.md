# Local Transactions, Two-Phase Commit and Sagas

## Keep the atomic boundary small

When one database owns the invariant, commit the business change and its outbox row together. Update search indexes, caches and analytics asynchronously. A failed subscriber can retry without extending a database lock across a network call.

Case: [News Feed Outbox](../../06-case-design/02-specific-application-system/03-news-feed/04-asynchronous-index-version-news-feed/02-outbox-events-and-derived-indexes.md).

## Why a local rollback cannot undo a remote charge

Consider this unsafe **pseudocode**:

```pseudocode
begin local transaction
    reserve_seat()
    call_payment_provider()
    create_ticket()
commit
```

A timeout can hide a successful charge. Rolling back the seat reservation will not refund it. Holding the lock through the call increases contention without adding cross-service atomicity.

## Two-phase commit

1. **Prepare:** each participant votes. A participant that votes yes must durably record its prepared state and retain the resources needed to commit.
2. **Decide:** the coordinator can commit only if every participant votes yes. It records the decision durably and notifies participants. A no vote requires abort.

A prepared participant that loses contact cannot safely guess the outcome. It can block while it recovers the decision. Consider 2PC for short transactions when all participants support the protocol and atomicity justifies the extra round trips, lock time and recovery costs. Do not assume that a payment provider or email service can participate.

## A Saga coordinates local transactions

Each step commits independently. For example:

```mermaid
flowchart LR
    A[Create order] --> B[Hold seat] --> C[Charge payment]
    C --> D[Confirm seat] --> E[Issue ticket]
```

If ticket issuance definitively fails after a charge, the workflow can refund the payment, cancel its own reservation and close the order. If issuance merely times out, first determine whether a ticket exists.

A Saga does not provide isolation across steps. Expose intermediate states such as `PAYMENT_PENDING` and `REFUND_PENDING`, and guard transitions against stale commands.

## Orchestration versus choreography

### Orchestration

The order service persists progress and decides which participant to call next. On the success path, every result goes back to it:

```mermaid
sequenceDiagram
    participant O as Order Service
    participant S as Seat Service
    participant P as Payment Service
    participant T as Ticket Service
    O->>S: Reserve seat
    S-->>O: Hold ID and expiry
    O->>P: Charge payment
    P-->>O: Payment confirmed
    O->>S: Confirm matching unexpired hold
    S-->>O: Reservation confirmed
    O->>T: Issue ticket for reservation
    T-->>O: Ticket ID
```

One service can report where an order is stuck and initiate compensation. It must understand the workflow and recover its own durable state after a crash.

### Choreography

Each service subscribes to events and publishes a new fact after its own commit. The arrows represent events, not synchronous calls:

```mermaid
flowchart TD
    O[Orders] -->|OrderCreated| S[Seats]
    S -->|SeatHeld| P[Payments]
    P -->|PaymentSucceeded| S
    S -->|ReservationConfirmed| T[Tickets]
    T -->|TicketIssued| O
```

Independent subscribers are easy to add, but failures, dependency cycles and compensation are harder to trace. Prefer an explicit orchestrator when one owner must manage deadlines and recovery.

## Compensation is not rollback

A refund is a new, auditable action. It may incur fees, fail or require manual review. Give it its own stable idempotency key and track it until confirmed. The goal is to restore business invariants, not erase history.

## Booking and payment recovery

Compare [Ticket Booking](../../06-case-design/02-specific-application-system/08-ticket-booking/01-ticket-booking-progressive-design-mainline.md#7-pressure-payment-is-remote-slow-and-sometimes-unknown) and [Payment System](../../06-case-design/02-specific-application-system/09-payment-processing/README.md#trace-a-timeout-without-charging-twice):

1. Reserve a seat in the inventory database with a hold ID and expiry.
2. Create a payment intent and reuse its operation key across attempts.
3. On timeout, record `PAYMENT_UNKNOWN`. Resolve the outcome by status query or callback instead of making a new charge.
4. Confirm the booking only if the hold is still valid and belongs to this order. If payment succeeded after expiry, refund or escalate; never take another customer's seat.
5. Reconcile orders, holds and provider records to find missed events.

## Choosing a transaction mechanism

| Requirement | Mechanism |
|---|---|
| One database owns the invariant | Local transaction |
| Atomic business write and event intent | Local transaction with an outbox |
| Short atomic commit across compatible participants | Evaluate 2PC and its blocking behavior |
| Long workflow or external side effects | Saga with durable state, compensation and reconciliation |
