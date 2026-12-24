# Ticket Booking: Case Review

## Design question

What happens when a charge succeeds after another buyer has acquired the seat?

[Scope](README.md) · [Worked design](01-ticket-booking-progressive-design-mainline.md) · [Practice](02-ticket-booking-review-and-practice.md)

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
| Hold | 5 min TTL, back on sale within 30 s; ~15,000 seats held on average (3 min per hold), 25,000 at most without payment extensions |

## Known uncertainties

Per-shard throughput depends on the database and row layout; the admission rate is meant to be tuned from live metrics, not fixed.
