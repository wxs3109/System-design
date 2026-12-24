# Optional: Payment State Machine and Reconciliation

Review [uncertain payment outcomes](../01-ticket-booking-progressive-design-mainline.md#7-pressure-payment-is-remote-slow-and-sometimes-unknown) before this exercise.

## 1. Authorize, confirm, capture

1. `CreateOrder` (local transaction): order `PendingPayment`, linked to a valid hold.
2. Extend the hold by a short grace period and mark `PaymentInFlight`.
3. Call the provider's **authorize** with idempotency key = `order_id:attempt_n` (recorded on the order before the call; a new attempt number only after a definitive decline).
4. On authorization, conditionally convert the entire valid hold to `SOLD` for this order. If it has expired, require a fresh atomic acquisition of the same seats.
5. If the seats are secured, capture with a distinct stable capture key. Confirm only after capture succeeds. If it times out, keep the assignment and query the same attempt. Release it on definitive failure.
6. If the seats cannot be secured: **void** the authorization; order `Expired` with a clear message.

Voiding an authorization is cleaner than refunding a capture: the payment was not captured.

With immediate capture, losing the seats requires a refund instead. Use `RefundPending` until the provider confirms the refund.

## 2. Unknown outcomes

| Situation | Action |
|---|---|
| Timeout on authorize | `PaymentUnknown`; query provider by key; webhook may also arrive |
| Crash after provider success, before recording | On restart, orders stuck in `PaymentInFlight` are queried |
| Webhook arrives twice or out of order | Handle by order ID and state machine: only legal forward transitions apply; duplicates are no-ops |
| Webhook claims success for an unknown order | Store and alert; reconciliation resolves |

Webhooks must be authenticated (provider signature) before they change state.

## 3. Reconciliation

- Near-real-time: a poller for orders in `PaymentInFlight`, `PaymentUnknown`, `Authorized` or `Capturing` for more than N seconds.
- Daily: match provider settlement files against orders by key and amount. Classes of mismatch: captured but not confirmed (refund or confirm), confirmed but not captured (capture or cancel), amount mismatch (investigate).
- Every mismatch is a ticket with an owner; the metric "captured without outcome after 1 hour" must be zero.

## 4. Refunds and cancellations

Key each refund by a stable refund ID. Move from `RefundRequested` to `RefundInFlight`, then to `Refunded` or `RefundFailed` only on a definitive result. Query unknown outcomes. On cancellation, invalidate the ticket before returning its seat to inventory.
