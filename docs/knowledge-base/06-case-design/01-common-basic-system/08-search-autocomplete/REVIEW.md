# Search Autocomplete: case review

## Conclusion

The outline (1 M QPS, ≤10 suggestions, P99 < 50 ms, 99.99% with fallback to an older validated version, trends in 5 min, removals in 60 s, hot-prefix isolation, de-identified logs) is kept and developed into a main line, practice, two optional deep dives and a Parking Lot. Spelling correction and personalization, listed in the outline's topics, are moved to optional/parked because they do not change the serving invariants.

```text
README → 01 main line → 02 review and practice → stop
```

## Core

- Precomputed top-K per prefix in memory.
- Immutable versioned snapshots, validation and rollback.
- Replication by locale; client, edge and in-process caching for hot prefixes.
- Streaming trend overlay merged at query time.
- Blocklist overlay and purge for the 60 s removal budget.
- Privacy thresholds on suggestions.

## Boundary

This basic system serves suggestions; the end-user product, result search and ranking belong to [Search and Autocomplete](../../02-specific-application-system/11-search-and-autocomplete/README.md).

## Unresolved

Index size and per-server QPS are order-of-magnitude estimates; real values depend on encoding and hardware.
