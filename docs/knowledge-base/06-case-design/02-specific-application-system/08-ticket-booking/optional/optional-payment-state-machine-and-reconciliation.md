# Optional: Payment State Machine and Reconciliation

Deepens section 7 of the [Progressive Design Mainline](../01-ticket-booking-progressive-design-mainline.md).

## 1. Authorize, confirm, capture

1. `CreateOrder` (local transaction): order `PendingPayment`, linked to a valid hold.
2. Extend the hold by a short grace period and mark `PaymentInFlight`.
3. Call the provider's **authorize** with idempotency key = `order_id:attempt_n` (recorded on the order before the call; a new attempt number only after a definitive decline).
4. On success: conditional update hold → `SOLD` for those seats.
5. If step 4 succeeds: **capture** (idempotent, same key family); order `Confirmed`.
6. If step 4 fails (seats lost): **void** the authorization; order `Expired` with a clear message.

Voiding an authorization is cleaner than refunding a capture: no money moved, no refund fees.

Some providers or payment methods only support immediate capture; then step 6 becomes a refund and the `RefundPending` state is used.

## 2. Unknown outcomes

| Situation | Action |
|---|---|
| Timeout on authorize | `PaymentUnknown`; query provider by key; webhook may also arrive |
| Crash after provider success, before recording | On restart, orders stuck in `PaymentInFlight` are queried |
| Webhook arrives twice or out of order | Handle by order ID and state machine: only legal forward transitions apply; duplicates are no-ops |
| Webhook claims success for an unknown order | Store and alert; reconciliation resolves |

Webhooks must be authenticated (provider signature) before they change state.

## 3. Reconciliation

- Near-real-time: a poller for orders in `PaymentInFlight`/`PaymentUnknown` older than N seconds.
- Daily: match provider settlement files against orders by key and amount. Classes of mismatch: captured but not confirmed (refund or confirm), confirmed but not captured (capture or cancel), amount mismatch (investigate).
- Every mismatch is a ticket with an owner; the metric "captured without outcome after 1 hour" must be zero.

## 4. Refunds and cancellations

A refund is its own state machine: `RefundRequested → RefundInFlight → Refunded | RefundFailed`, keyed by refund ID. When a ticket is cancelled, seats return to inventory only after the ticket is invalidated, so a refunded ticket cannot also be scanned at the gate.
