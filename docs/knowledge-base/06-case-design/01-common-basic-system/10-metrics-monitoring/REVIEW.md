# Metrics Monitoring: Case Review

## Conclusion

The case grew from a short outline into a pressure-driven main line. The original decisions are kept: no unbounded cardinality, accepted data queryable by tenant and time range, deduplicated and auditable alert transitions, 15 days raw and 13 months downsampled, 10M samples/s, query P99 < 2 s, alert P99 < 30 s, 99.99% ingest availability, and an independent dead-man signal.

Default path:

```text
README → 01 Progressive Design Mainline → 02 Review and Practice → stop
```

## What stays in the core

- Series identity and cardinality as the dominant cost.
- Series-hash sharding with RF3 and write quorum; WAL and object-storage blocks.
- Per-tenant limits and shuffle sharding.
- Query splitting, result cache, downsampling with composable aggregates.
- Separate alert evaluation path, alert state machine, duplicate-tolerant HA alert manager.
- Dead-man switch outside the platform.

## What moved out

- Encoding details (delta-of-delta, XOR, chunk layout) → [optional storage encoding](optional/optional-storage-encoding-and-downsampling.md).
- Limit tables and query cost control → [optional cardinality control](optional/optional-cardinality-control-and-query-limits.md).
- Global view, streaming aggregation, logs/traces, anomaly detection → [Parking Lot](PARKING-LOT.md).

## Numbers to keep consistent

| Number | Value |
|---|---|
| Ingest | 10M samples/s, 200M active series, 15 s interval, ~1,000 tenants |
| Replication | RF3, write quorum 2 |
| Head memory | ~5 KB/series → ~3 TB → ~60 ingesters |
| Raw storage | ~1.5 B/sample → ~1.3 TB/day, ~19 TB / 15 days |
| Rollups | 5-minute, ~0.6 TB/day, ~230 TB / 13 months |
| SLOs | Query P99 < 2 s (last hour), alert P99 < 30 s, self-failure detection < 2 min |

## Known uncertainties

Per-series memory and bytes-per-sample vary by implementation and label size; they are planning numbers. The alert manager's "usually exactly once" depends on gossip and staggering, not a consensus protocol.
