# Proximity Service: case review

## Conclusion

One pressure-driven path from a SQL range scan to a replicated, cached spatial index, plus the moving-objects variation. Index comparison is optional; ranking, polygons, ETA and privacy are parked.

```text
README → 01 main line → 02 review and practice → stop
```

## What is kept on the main line

- Search contract with cursor and separate details.
- Estimates that show a read-dominated workload with an in-memory-sized index.
- Geohash precision, neighbor expansion and distance filtering; quadtree and S2 as alternatives.
- Density handling, read replicas, cell-keyed caching, hot cells, latency budget.
- Source of truth vs derived index with CDC and versioned upserts.
- Moving objects as a separate write-heavy design.

## What is isolated

- [optional: Spatial index comparison](optional/optional-spatial-index-comparison.md): geohash internals, quadtree k-nearest, S2 vs H3, R-tree.

## What is deliberately omitted

- Full schemas, mobile SDK details, map rendering.
- Exact library APIs.

## Consistency check of numbers

- 100 M DAU × 5 = 500 M/day ≈ 5,800/s average, ≈ 20k/s peak.
- 200 M × ~24 B ≈ 5 GB, ×2 overhead ≈ 10 GB index; 200 M × 1 KB = 200 GB source table.
- 5 M drivers / 5 s = 1 M updates/s; ≈ 20k/s per shard at 50 shards.

## Completion judgment

A learner who can redo the estimates, defend the index choice, draw read and edit paths, and adapt the design to moving objects has finished.
