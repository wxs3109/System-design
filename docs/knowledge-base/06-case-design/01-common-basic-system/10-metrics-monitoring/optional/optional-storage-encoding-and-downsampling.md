# Optional: Storage Encoding and Downsampling

Read this only if you want to know why ~1.5 bytes per sample is plausible and how rollups stay correct. Return to the [Progressive design](../01-metrics-monitoring-progressive-design-mainline.md) afterwards.

## 1. Why per-series chunks compress so well

Samples of one series are stored together in chunks of ~120 samples (about 30 minutes at 15 s):

- **Timestamps**: scrape intervals are nearly regular, so the delta between deltas (delta-of-delta) is usually 0 and encodes in 1 bit.
- **Values**: consecutive float values are often equal or close; XOR with the previous value leaves many leading and trailing zero bits, so only the meaningful middle bits are stored.

This is the encoding described in Facebook's Gorilla paper (2015), which reported about 1.37 bytes per sample on their data. Counters that change every sample and noisy gauges compress worse (2–4 bytes); idle series compress better. Hence the planning number ~1.5 B/sample.

The cost: a chunk must be decoded sequentially, so random access inside a chunk is not possible. That is fine for range scans, which is all a TSDB does.

## 2. Block layout

A 2-hour block is immutable and contains:

- chunk files (compressed samples, grouped by series);
- an index: series ID → label set and chunk references, plus **postings lists** (label name=value → sorted series IDs), which make `service="cart" AND code="500"` an intersection of sorted lists;
- tombstones for deletions; metadata (time range, tenant, resolution).

Immutability makes caching, replication to object storage and compaction simple: compaction reads several blocks and writes a new one, then deletes the inputs.

## 3. Compaction steps

1. **Vertical**: merge the three replica blocks of the same 2 h range, deduplicate identical samples.
2. **Horizontal**: merge adjacent blocks into larger ranges (for example 2 h → 12 h → 24 h) to reduce the number of index lookups per query.
3. **Downsample**: after ~2 days, write a 5-minute resolution block.
4. **Retention**: delete raw blocks older than 15 days only after their rollup block exists ([invariant 5](../README.md#5-core-invariants)); delete rollups older than 13 months.

## 4. Correct rollups

For each five-minute gauge bucket keep `min`, `max`, `sum` and `count`. For a union of complete buckets, add the sums and counts separately before dividing. Minima and maxima compose exactly over those same boundaries.

For counters, preserve reset-aware increases, elapsed time and boundary samples so the merge accounts for changes between buckets. A last value alone loses resets. For a histogram, aggregate increases by compatible bucket boundary before estimating a percentile. Never average precomputed percentiles.

A rollup cannot recover the exact shape of a ten-second spike or an arbitrary partial-bucket query. Expose the resolution in the result.

## 5. Storage alternatives

| Option | Fit |
|---|---|
| Specialized TSDB blocks (as above; Prometheus-style, used by Thanos, Cortex, Mimir) | Best compression and label-query speed |
| Wide-column store (Cassandra / Bigtable-style rows per series per time bucket) | Used by older systems; good writes, label queries need a separate index |
| Columnar OLAP (for example ClickHouse) | Good for high-cardinality analytics and flexible SQL; less efficient for the classic per-series rate queries |
