# Idempotency, Retry and Deduplication

A timeout can hide a successful charge. A consumer can crash after committing work but before acknowledging a message. The goal is to tolerate repeated attempts without repeating the business effect.

## Reliability lessons

1. [Timeout and Safe Retry](01-timeout-and-safe-retry.md)
2. [Idempotent APIs and External Side Effects](02-idempotent-api-and-external-side-effect.md)
3. [Idempotent Consumption, Deduplication and Out-of-Order Events](03-message-idempotency-deduplication-and-out-of-order.md)
4. [DLQ, Replay, Reconciliation and Verification](04-dlq-replay-reconciliation-and-verification.md)

## Choosing a recovery path

- **Unknown payment outcome:** query the original operation. Retry only if the effect is safe to repeat, the same scoped key is reused and the deadline permits it.
- **Consumer crash:** acknowledge after commit. A unique business key or inbox transaction prevents redelivery from duplicating the effect.
- **Known processing failure:** retry transient errors within budget. Isolate poison messages and replay after repair.
- **Silent omission:** no failed message may exist. Reconcile feed entries against authoritative posts and follow relationships.
