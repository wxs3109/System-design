# Notification System: case review

## Conclusion

The former outline (scope, invariants, NFRs, core topics) was kept and expanded into one pressure-driven main line, an interview practice file, two optional deep dives and a Parking Lot. All outline decisions survive: 500,000/s peak, three traffic classes, 10 s for security notifications, durable acceptance, DLQ, 60 s preference freshness, per-tenant/channel/provider quotas.

Default path:

```text
README → 01 main line → 02 review and practice → stop
```

## What is in the core

- Accept/dispatch split, outbox, and what `202`, `SENT`, `DELIVERED` prove.
- Deterministic task IDs, CAS lease, honest duplicate windows.
- Priority bulkheads including reserved provider capacity.
- Staged fan-out and campaign pacing.
- Dispatch-time consent re-check.
- Provider rate limit, breaker, failover, delay queue, expiry, DLQ.
- Receipts as monotonic derived status.

## What is optional

- Detailed state machine and dedup at scale.
- Provider routing table, shared limits, reserved shares, budget and SMS fraud.

## What is parked

Multi-region, inbox product, campaign tooling, send-time optimization, own SMTP/carrier.

## Unresolved assumptions

Provider limits and SMS prices are order-of-magnitude placeholders; real contracts vary widely.
