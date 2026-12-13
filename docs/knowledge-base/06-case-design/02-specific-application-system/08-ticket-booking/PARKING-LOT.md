# Ticket Booking: Parking Lot

Not needed to complete the case. Reopen a topic only when its signal appears.

## 1. Multi-region active-active inventory

Reopen when: a region outage during an on-sale is unacceptable. Prefer a per-event home region with warm standby; active-active writes on one event need inventory partitioned per region or a consensus store across regions, adding latency to every hold. See [Cell and Multi-Region Topology](../../../05-general-design-patterns/09-cell-and-multi-region-topology/README.md).

## 2. Dynamic pricing

Reopen when: prices change during the sale. Holds must lock the price; the order records the quoted price; fairness auditing becomes a pricing audit as well.

## 3. Resale and transfer marketplace

Reopen when: tickets can be transferred or resold. Ticket ownership becomes its own state machine; the original seat inventory is no longer the only truth for "who holds seat A12".

## 4. Gate scanning and offline validation

Reopen when: entry validation is in scope. Signed, rotating tickets validated offline at the gate, with a sync of used-ticket lists to detect duplicates.

## 5. Payment ledger internals

Reopen when: we become the payment processor. Then it is the payment-system case, not this one.

## 6. Advanced anti-bot

Device attestation, behavioural scoring, verified-fan registration. These change enforcement quality, not the architecture.

## 7. Reopening rule

A topic enters the main line only if it changes the architecture, an invariant, the dominant capacity or the failure semantics, and you can name the scenario that fails without it.
