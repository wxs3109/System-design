# Notification System: case review

## Test the guarantee

A provider accepts an SMS, but the dispatcher crashes before saving the reply. A durable request and a task lease prevent lost work, not duplicate sends. Reuse the idempotency key when retrying the same provider, if supported. It cannot deduplicate a send at another provider. For non-critical traffic, reconcile the outcome before failing over. For `critical`, fail over immediately and accept a possible duplicate.

## Design checks

- Accept/dispatch split, outbox, and what `202`, `SENT`, `DELIVERED` prove.
- Deterministic task IDs, one send record per device for push, CAS lease, honest duplicate windows.
- Priority bulkheads from the intake on, including reserved provider capacity.
- Staged fan-out and campaign pacing.
- Dispatch-time consent re-check.
- Provider rate limit, breaker, failover, delay queue, expiry, DLQ.
- Receipts as monotonic derived status.

## Optional trade-offs

- Detailed state machine and dedup at scale.
- Provider routing table, shared limits, reserved shares, budget and SMS fraud.

## Scope limits

Multi-region, inbox product, campaign tooling, send-time optimization, own SMTP/carrier.

## Assumptions to verify

Provider limits and SMS prices are order-of-magnitude placeholders; real contracts vary widely.

## Further practice

- [Case assumptions](README.md)
- [Design walkthrough](01-notification-system-the-main-line-of-progressive-design.md)
- [Review and practice](02-notification-system-review-and-practice.md)
- [delivery state machine and deduplication](optional/optional-delivery-state-machine-and-deduplication.md)
- [provider routing, failover and quotas](optional/optional-provider-routing-failover-and-quotas.md)
- [When to extend the design](PARKING-LOT.md)
