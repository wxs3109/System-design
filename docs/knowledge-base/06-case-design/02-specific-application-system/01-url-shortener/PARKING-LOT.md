# URL Shortener: Parking Lot

These topics are not needed to finish this case. Reopen one only when its condition is real.

## 1. Mutable links

Reopen when: owners must change the target of an existing code.

Then the mapping is no longer immutable. Every cache layer needs an invalidation path for target changes, the status version must cover the target, and the 301 option disappears entirely. Decide whether the 5-minute staleness bound still holds for target changes.

## 2. Multi-Region reads and writes

Reopen when: a Region outage of creates is unacceptable, or users far from the Region of record see redirect latency above budget on cache misses.

Questions to answer first: per-Region disjoint ID ranges versus a single Region of record; how a custom alias is claimed globally without two Regions both succeeding; how the deny list replicates within 60 s. See [Cell and multi-Region topology](../../../05-general-design-patterns/09-cell-and-multi-region-topology/README.md).

## 3. Analytics product

Reopen when: click data is sold or billed, or the product needs geo / referrer / device dashboards.

Then: every click must be recorded (CDN logs as a source of truth), exactly-once aggregation or deduplication, an analytical store separate from the online store, privacy and retention rules for client data.

## 4. Branded domains

Reopen when: customers bring their own domains.

Then: domain verification, TLS certificate issuance and renewal, per-domain code namespaces, routing by Host header.

## 5. Cold storage tiering

Reopen when: storage cost of 5-year links dominates the budget.

Then: move links with no clicks for N months to cheaper storage with a slower read path; keep a compact existence filter so the hot path can still answer 404 fast.

## 6. Reopening rules

A topic enters the main line only if a real requirement or measured bottleneck appears, it changes architecture, invariants, capacity or failure semantics, and you can state the scenario that fails without it.
