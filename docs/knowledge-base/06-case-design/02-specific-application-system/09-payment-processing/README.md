# Designing a payment processing system

## Case portrait

| Dimensions | Focus |
|---|---|
| Primary Archetype | Financial Ledger / Distributed Workflow |
| Core invariants | A retry cannot charge twice. Every journal entry balances, and corrections are append-only and auditable. |
| Quality attribute priority | Correctness → Security / Auditability → Availability |
| Traffic / Data Shape | QPS is usually not the biggest problem; external channels, asynchronous callbacks, Retry and Unknown Outcome dominate |
| Failure strategy | Query and reconcile unknown outcomes. Never assume a timed-out charge failed. Reject writes if authorization is uncertain. |
| Security Boundaries | Payment Credentials, Fraud, mTLS/Signature, PCI Scope, Auditing and Segregation of Duties |
| Key Patterns | Payment Intent, Idempotency, Immutable Ledger, Outbox, State Machine, Saga, Reconciliation |

## Functional boundaries
- The basic version supports Payment Intent, payment confirmation, refund, merchant callback, double-entry accounting and Reconciliation.
- Complete Fraud Model, Chargeback/Dispute process and cross-border clearing as subsequent extensions.

## Service targets and sizing assumptions

- Size for a global peak of 20,000 payment confirmations/s, with provider callbacks briefly reaching twice that rate. Isolate quotas and retry budgets by merchant and route.
- Reuse the same idempotency key for retries of one payment. Debits and credits must balance in each currency. Correct errors with new entries.
- Internal journal write availability target 99.99%, confirmed Journal Entry RPO close to 0, RTO < 30 minutes.
- Bound each provider call by a deadline. Return Pending when the result is unknown and reconcile using the same attempt ID.
- Merchant callback is At-least-once, signed and replayable; 95% are delivered within 1 minute after the status is determined. Continuous failure will result in DLQ.

### Size a smaller deployment first

At 1 million payments/day, average throughput is about 12/s, or 120/s at a 10× peak. Over ten years that is 3.65 billion payments. At two 200-byte postings each, the ledger alone needs about 1.46 TB before indexes, replicas and backups. Start with a transactional relational database here; the larger peak above is a separate scale assumption.

## End-to-end request flow

1. The merchant creates a payment intent with an order ID, amount, currency and idempotency key. Reject reuse of that key for a different request.
2. The client confirms with a tokenized payment method. Check authorization, limits and risk policy before recording an attempt.
3. Call the payment provider with a stable attempt ID. Distinguish success, definitive failure and unknown outcome. A timeout is not a decline.
4. Apply only valid state transitions from responses or verified callbacks. Duplicate or out-of-order callbacks must not repeat a charge or reverse a final result.
5. Commit the payment outcome, balanced journal entry and outbox record in one local transaction.
6. Deliver signed merchant notifications at least once. Merchants deduplicate by event ID or query the payment directly.
7. Record each refund as a separate workflow and journal entry. Reconcile long-pending attempts and mismatches with the provider rather than rewriting history.

### Trace a timeout without charging twice

1. A payment service provider (PSP) hosts card entry. Send its token, not a card number, to `POST /payments` with an order ID, amount, currency and `Idempotency-Key`. Keep raw card data out of application storage and logs.
2. Claim `(merchant, key)` with a unique constraint. Store a request fingerprint, payment ID and response. Reject changed parameters with `409`; a concurrent duplicate waits for the claim to commit and gets the existing pending ID, and a completed retry gets the saved response. `GET /payments/{id}` returns current status.
3. Persist the attempt and its PSP request ID before sending. For immediate capture, move from `CREATED` to `PENDING`, then to `SUCCEEDED` or a definitive `FAILED`. Timeout means **unknown**, not failed: return `202`, query the original PSP and await its signed webhook. Retry transient errors with bounded exponential backoff and jitter; resend a charge only under the same still-valid PSP idempotency guarantee. Do not retry a hard decline.
4. Verify the webhook signature, match the attempt, amount and currency, and deduplicate by `(PSP, event_id)`. Only allow valid state transitions: a delayed pending event cannot reverse success. The synchronous response and webhook share one settlement path keyed by capture ID.
5. In one local transaction, record success, post the journal once and enqueue the outbox event. For a USD 10 capture without fees, debit PSP receivable 1,000 cents and credit merchant payable 1,000 cents: signed postings sum to zero. Derive balances from postings; correct mistakes with new entries. At day end, match PSP settlements to attempts and journals and investigate missing or mismatched entries.

## Core topics

- Payment Intent, Payment Attempt, Provider Request ID and multi-layered Idempotency Boundary.
- Valid state transitions between pending, authorized, captured, declined, cancelled and refunded states. Treat an unknown outcome as a reason to query, not to charge again.
- Double-entry accounting, immutable journal entries, corrections, derived balances and period close.
- Channel Routing, Deadline, Circuit Breaker, Asynchronous Callbacks, Retry Budget and Compensation.
- Transactional Outbox, Webhook Delivery, event sequence, Deduplication and queryable final state.
- Reconciliation, basic risk controls, Tokenization, auditing, separation of duties and PCI boundaries.

## Essential data and ownership

| Data | Roles | Consistency Focus |
|---|---|---|
| Payment Intent | The business identity of a merchant fund request | Merchant + Idempotency Key is unique; the amount and currency cannot be changed silently after confirmation |
| Payment Attempt | An actual attempt on a channel | Stable Provider Request ID; logs synchronous response and Unknown Outcome |
| Provider Event | Channel Callback / Original evidence of query results | Verify signature, retain Payload Hash, and remove duplicates by Provider Event ID |
| Journal Entry / Posting | Internal accounting facts | Debit and credit balance, Append-only, corrected with Correction instead of overwriting |
| Refund | Independent refund Workflow | Cannot exceed the refundable amount; can be retroactively associated with the original Payment and Ledger |
| Outbox / Webhook Delivery | Internal and external status propagation records | At-least-once, stable Event ID, save Attempt and confirmation status |
| Reconciliation Record | Differences between channels, Payment State and Ledger | Interpretable, repeatable, auditable repair actions |

## Key trade-offs

- Waiting for a provider gives a simpler response but exposes the API to provider latency. A deadline and Pending response require a status endpoint, callbacks and reconciliation.
- Unable to rely on a global Exactly-once Transaction across local databases and external channels; stable business IDs, idempotent Channel APIs, Immutable Ledgers and reconciliations are more reliable than "blindly retry until success".
- Keeping payment state and the ledger in one database permits an atomic commit. Splitting the services improves isolation but requires an outbox, idempotent consumers and reconciliation.
- **Switching PSPs:** a circuit breaker can route new payments elsewhere. For an existing attempt, switch only if the first PSP guarantees it cannot settle and another attempt is permitted, or both routes enforce one shared deduplication contract. Sending the same key to two independent PSPs does not do this. A timeout or a temporary “not found” is not proof: keep the payment pending and reconcile.
- Real-time balance materialization can reduce query latency, but authoritative facts should still be immutable Posting; Snapshot and Cache must be able to be reconstructed from Journal Replay.

## Interview questions

- How do you resolve an unknown payment outcome without a duplicate charge?
- Provider first returns a timeout, then Callback succeeds, and Merchant has initiated Retry. How does the status converge?
- When the Ledger has been accounted for but the Payment Event has not been posted, how to restore it and avoid repeated posting?
- When Refund is successful and Merchant Webhook fails for a long time, what should be displayed in external inquiries and internal accounts respectively?
- What are the safety prerequisites for multi-channel failover, and what errors must not automatically switch channels?

## Design exercises in order

1. Payment Contract, Intent, Attempt, Idempotency Key and state machine;
2. Channel Adapter, Unknown Outcome, Callback, Retry and channel query;
3. Immutable Ledger, Posting, Balance and Correction;
4. Outbox, Merchant Webhook, Refund, Saga and Compensation;
5. Reconciliation, Fraud, Audit, PCI Boundary, Recovery and Multi-region.
