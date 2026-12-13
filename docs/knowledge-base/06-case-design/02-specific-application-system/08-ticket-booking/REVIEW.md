# Ticket Booking: Case Review

## Conclusion

The outline became a pressure-driven case. Kept from the outline: Scarce-resource Transaction archetype, correctness → fairness → peak availability, 1,000,000 read QPS and 100,000/s hold attempts at a hot on-sale, core writes controlled by a waiting room, fail-closed when inventory is uncertain, 5-minute hold TTL with reallocation within 30 s, hold result P99 < 1 s, second-level staleness for search, and Pending + query/reconciliation for unknown payments.

Default path:

```text
README → 01 Progressive Design Mainline → 02 Review and Practice → stop
```

## Core content

- Seat state model and conditional updates, multi-seat all-or-nothing.
- Hold TTL with lazy takeover and sweeper.
- Order state machine, authorize/capture, idempotency keys, unknown state, paid-after-expiry, outbox, reconciliation.
- Stale-tolerant read model and CDN.
- Waiting room with admission tokens sized to core capacity.
- Bot enforcement points, failures and validation signals.

## Moved out

- Queue policy and token details → [optional waiting room](optional/optional-waiting-room-and-fairness.md).
- Payment edge cases → [optional payment state machine](optional/optional-payment-state-machine-and-reconciliation.md).
- Multi-region, pricing, resale, gate scanning → [Parking Lot](PARKING-LOT.md).

## Numbers to keep consistent

| Number | Value |
|---|---|
| Hot show | 2M arrivals, 50k seats, ~2.5 seats/order → ~20k orders |
| Reads | ~1M QPS on one event |
| Uncontrolled holds | ~100k/s |
| Shard capacity | ~2,000–5,000 seat updates/s |
| Admission | ~2,000 buyers/min, ~6,000 in selection |
| Hold | 5 min TTL, back on sale within 30 s |

## Known uncertainties

Per-shard throughput depends on the database and row layout; the admission rate is meant to be tuned from live metrics, not fixed.
