# Web Crawler: case review

## Test the guarantee

A frontier owner fails while a fetch is in flight. Preserve the host delay and lease across takeover. Check current policy before another fetch and reject a stale completion, even if the page was downloaded successfully.

## Core

- Two-layer frontier: priority vs politeness.
- Host partitioning; URL store as source of truth; leases.
- `robots.txt` semantics including failure defaults.
- Canonicalization, Bloom filter, exact and near-duplicate fingerprints.
- Traps, deadlines, byte caps, SSRF.
- Adaptive recrawl under a fixed budget.

## Optional

Frontier sizing and host/domain/IP keys; Bloom and SimHash math; trap table; recrawl theory.

## Parked

Rendering, multi-DC, index, archive versioning, site agreements.

## Assumptions to verify

The 1-second default delay and 24 h `robots.txt` cache are conventions, not universal rules; average page and link counts vary by corpus.

## Further practice

- [Case assumptions](README.md)
- [Design walkthrough](01-web-crawler-the-main-line-of-progressive-design.md)
- [Review and practice](02-web-crawler-review-and-practice.md)
- [deduplication, traps and recrawl](optional/optional-dedup-traps-and-recrawl.md)
- [frontier internals and politeness scheduling](optional/optional-frontier-and-politeness-scheduling.md)
- [When to extend the design](PARKING-LOT.md)
