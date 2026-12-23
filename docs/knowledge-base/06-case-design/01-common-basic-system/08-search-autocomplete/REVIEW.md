# Search Autocomplete: case review

## Test the guarantee

A removed suggestion still appears on a cached prefix. Check the blocklist at serving time, invalidate affected caches and include response age in the 60-second removal budget. A rollback must never restore a blocked result.

## Core

- Precomputed top-K per prefix in memory.
- Immutable versioned snapshots, validation and rollback.
- Replication by locale; client, edge and in-process caching for hot prefixes.
- Streaming trend overlay merged at query time.
- Blocklist overlay and purge for the 60 s removal budget.
- Privacy thresholds on suggestions.

## Boundary

This basic system serves suggestions; the end-user product, result search and ranking belong to [Search and Autocomplete](../../02-specific-application-system/11-search-and-autocomplete/README.md).

## Assumptions to verify

Index size and per-server QPS are order-of-magnitude estimates; real values depend on encoding and hardware.

## Further practice

- [Case assumptions](README.md)
- [Design walkthrough](01-search-autocomplete-the-main-line-of-progressive-design.md)
- [Review and practice](02-search-autocomplete-review-and-practice.md)
- [trends, removal and personalization](optional/optional-trends-removal-and-personalization.md)
- [trie, top-K and index layout](optional/optional-trie-topk-and-index-layout.md)
- [When to extend the design](PARKING-LOT.md)
