# Metrics Monitoring: Case Review

## Test the guarantee

A tenant adds a unique request ID to every sample. Check new-series rejection and head memory, then verify that alert evaluation still meets its deadline. An independent heartbeat receiver must notice if the entire platform stops.

## Design checks

- Series identity and cardinality as the dominant cost.
- Series-hash sharding with RF3 and write quorum; WAL and object-storage blocks.
- Per-tenant limits and shuffle sharding.
- Query splitting, result cache, downsampling with composable aggregates.
- Separate alert evaluation path, alert state machine, duplicate-tolerant HA alert manager.
- Dead-man switch outside the platform.

## Related trade-offs

- Encoding details (delta-of-delta, XOR, chunk layout) → [optional storage encoding](optional/optional-storage-encoding-and-downsampling.md).
- Limit tables and query cost control → [optional cardinality control](optional/optional-cardinality-control-and-query-limits.md).
- Global view, streaming aggregation, logs/traces, anomaly detection → [Parking Lot](PARKING-LOT.md).

## Capacity assumptions

| Number | Value |
|---|---|
| Ingest | 10M samples/s, 200M active series, 15 s interval, ~1,000 tenants |
| Replication | RF3, write quorum 2 |
| Head memory | ~5 KB/series → ~3 TB → ~60 ingesters |
| Raw storage | ~1.5 B/sample → ~1.3 TB/day, ~19 TB / 15 days |
| Rollups | 5-minute, ~0.6 TB/day, ~230 TB / 13 months |
| SLOs | Query P99 < 2 s (last hour), alert P99 < 30 s, self-failure detection < 2 min |

## Known uncertainties

Per-series memory and bytes-per-sample vary by implementation and label size; they are planning numbers. Gossip and staggered sends reduce duplicate notifications but cannot eliminate them during a partition.

## Further practice

- [Case assumptions](README.md)
- [Design walkthrough](01-metrics-monitoring-progressive-design-mainline.md)
- [Review and practice](02-metrics-monitoring-review-and-practice.md)
- [Cardinality Control and Query Limits](optional/optional-cardinality-control-and-query-limits.md)
- [Storage Encoding and Downsampling](optional/optional-storage-encoding-and-downsampling.md)
- [When to extend the design](PARKING-LOT.md)
