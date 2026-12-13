# Web Crawler: case review

## Conclusion

The outline (100,000 pages/s, billions of frontier URLs, 99.9% no silent loss, 10-minute policy updates, hourly/daily recrawl, <1% duplicate content, deadlines and isolation) is kept and developed into a main line, practice, two optional deep dives and a Parking Lot.

```text
README → 01 main line → 02 review and practice → stop
```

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

## Unresolved

The 1-second default delay and 24 h `robots.txt` cache are conventions, not universal rules; average page and link counts vary by corpus.
