# Distributed Cache: design review

## Pressure and response

| Pressure | Mechanism and limit |
|---|---|
| The working set exceeds memory | Partition by key and budget for metadata, replicas and eviction. A cache remains a disposable copy. |
| Request rate or bandwidth exceeds one node | Distribute partitions and measure bytes as well as requests. Average utilization can hide a saturated node. |
| Adding nodes remaps many keys | Move stable logical partitions in batches. Pause migration when origin load approaches its limit. |
| A partition owner fails | Fence the old owner before promoting a replica. Asynchronous replication can lose recent fills or invalidations. |
| A cold start amplifies misses | Coalesce concurrent fills and cap origin traffic. Excess requests must degrade or fail rather than swamp the origin. |
| One hot key saturates its owner | Isolate it or use short-lived local copies if staleness is acceptable. Adding shards alone cannot split one key. |

## Test the guarantee

At 5 million reads/s, a hit-rate drop from 99% to 80% raises potential origin traffic from 50,000 to 1 million reads/s. Measure rejected fallbacks as well as cache hits.

## Further practice

- [Case assumptions](README.md)
- [Design walkthrough](01-distributed-cache-progressive-design-mainline.md)
- [Review and practice](02-distributed-cache-review-and-practice.md)
- [cache and source data boundaries](optional/optional-cache-and-source-data-boundaries.md)
- [shard migration and hotspots](optional/optional-shard-migration-and-hotspots.md)
- [When to extend the design](PARKING-LOT.md)
