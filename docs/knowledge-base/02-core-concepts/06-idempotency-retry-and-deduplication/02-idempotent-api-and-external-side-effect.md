# Idempotent APIs and External Side Effects

## What makes a request idempotent?

Repeating one logical operation has the same intended effect as executing it once. The response can differ and each attempt still costs resources.

| Example | Idempotent? | Why |
|---|---|---|
| `GET /users/42` | Yes | Reads the profile without modifying it. |
| `DELETE /users/42` | Yes | The target remains absent even if a retry returns 404. |
| `PUT /profiles/42` | Yes, for replacement | Reapplying the same representation sets the same state. |
| `POST /payments` | Not by default | Each call could create a new payment. |
| `POST /payments` with enforced idempotency | Within the key's scope and lifetime | Attempts map to one operation. |
| `balance = balance + 100` | No | Each execution adds another 100. |

Check the implementation, not just the method name. A unique payment row does not by itself prevent a second charge or receipt. Check request handling, database writes and external effects separately.

## Scope the key to one intent

Generate a unique key before the first attempt and persist it across retries and restarts:

```http
POST /payments HTTP/1.1
Idempotency-Key: 01J5M7...
Content-Type: application/json

{"order_id": "order-123", "payee": "shop-7", "amount": 5000, "currency": "CAD"}
```

Use the same key for another attempt at this payment, not for a new purchase. Require non-null values and enforce uniqueness on `(scope, idem_key)`, where `scope` identifies the authenticated tenant, caller and operation. Authorize access before replaying a result. The key is not a credential.

## Bind the key to a request fingerprint

Fingerprint the normalized order, payee, amount and currency. Here amounts are in cents. Specify defaults and field ordering. Exclude per-attempt timestamps and trace IDs. Reject a different fingerprint under the same key, for example with `409 Conflict`. Otherwise a request for CAD 80 might replay a success for CAD 50.

## Claim the key atomically before writing

A separate lookup followed by an unconditional insert lets two callers race. Make the unique constraint choose the winner. Store the fingerprint, status, resource ID, replayable response and expiry alongside the key.

This **transaction pseudocode** creates a local pending payment, not a successful charge. `insert_if_absent` returns the affected-row count for the unique key and raises on other errors.

```pseudocode
begin transaction
claimed = insert_if_absent(scope, key, hash, IN_PROGRESS)
if claimed == 0:
    rollback
    return resolve_existing(scope, key, hash)

insert_payment(payment_id, order_id, payee, amount, currency, PENDING)
insert_outbox(ChargeRequested, payment_id)
result = accepted(202, payment_id)
save_result(scope, key, SUCCEEDED, result)
commit
return result
```

Here `SUCCEEDED` describes **creation of the payment request**. The payment itself remains `PENDING`. Roll back on errors before commit. If the commit outcome is unknown, resolve it using the same key.

Read the existing record in a fresh transaction. Check the fingerprint first, then replay `SUCCEEDED` or a stored `FAILED_FINAL` result. For a separately committed `IN_PROGRESS` claim, wait briefly or return a status link. If no committed record is visible, retry the claim within budget; never bypass it.

## External side effects

1. Publish the committed charge command through the [transactional outbox](../05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md#transactional-outbox).
2. For this single-charge example, use the payment ID as the stable provider key. If a payment has several distinct provider operations, persist a separate key per operation and reuse it for every transport retry. After a timeout, query its status or retry only under the provider's idempotency contract.
3. Deduplicate callbacks by provider event ID and guard payment state transitions.
4. Reconcile unresolved outcomes with provider records. Without safe retry or a reliable status query, escalate for review rather than issuing another charge.

## Design checklist

- Which attempts share a key, and when does a new intent require a new key?
- Which fields determine whether two requests match?
- Does one transaction commit the claim, business write, outbox row and replayable result?
- Who resolves stalled requests or unknown provider outcomes?
- What prevents a second charge after the key expires?
