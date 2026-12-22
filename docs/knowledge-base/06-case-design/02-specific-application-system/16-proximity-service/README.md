# Design a Proximity Service (Nearby Search)

This case trains how to answer "find businesses near me" at scale: from a naive latitude/longitude scan to a spatial index (geohash, quadtree, S2-style cells), then read scaling, caching and freshness, and finally the moving-objects variation where locations change every few seconds. Each component appears only when a specific pressure forces it.

The default learning path has three documents:

1. This article: scope, assumptions, architecture map and completion criteria.
2. [Progressive Design Mainline](01-proximity-service-the-main-line-of-progressive-design.md): from a SQL range scan to a replicated, cached spatial index, plus moving objects.
3. [Review and Practice](02-proximity-service-review-and-practice.md): a 45-minute interview walkthrough, follow-ups, mistakes, variations and self-check.

Deep dive on demand: [Spatial index comparison](optional/optional-spatial-index-comparison.md). Ranking by relevance, routing ETAs and global multi-region writes stay in the [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#functional-boundaries); [Service targets](#acceptable-nfr-design-assumptions) |
| Estimation | [Search traffic and index size](01-proximity-service-the-main-line-of-progressive-design.md#2-estimates-that-change-decisions) |
| API and Data Model | [API](01-proximity-service-the-main-line-of-progressive-design.md#1-fix-the-contract); [Core model](#core-model) |
| High-Level Architecture | [Nearby search and index updates](#target-architecture-map) |
| Deep Dive | [Spatial cells](01-proximity-service-the-main-line-of-progressive-design.md#4-pressure-2-d-query-on-1-d-indexes--map-space-to-cells); [Choosing precision](01-proximity-service-the-main-line-of-progressive-design.md#5-pressure-uneven-density--precision-by-radius-and-result-count) |
| Trade-offs and Extensions | [Moving objects](01-proximity-service-the-main-line-of-progressive-design.md#8-variation-moving-objects-drivers-friends-nearby); [Variations](02-proximity-service-review-and-practice.md#4-variations) |

## Case portrait

| Dimension | Focus |
|---|---|
| Primary Archetype | Geospatial Query (read-heavy lookup over a spatial index) |
| Core invariants | A search returns every visible business within the requested radius that existed in the index snapshot (no false negatives from cell boundaries); results are ranked by true distance, not cell order; a closed or deleted business disappears within the declared freshness window |
| Quality attribute priority | Availability → Read latency → Freshness → Write latency |
| Traffic / Data Shape | 100:1 or more read/write; 200 M businesses, small records; strongly uneven density (city centers vs deserts); reads spike by time of day and geography |
| Failure strategy | Serve from read replicas and cached cells; stale results (minutes) are acceptable; business edits may be delayed but never lost |
| Security boundary | User location is personal data: do not log raw coordinates with user IDs; rate-limit search to block scraping of the full business list; business edits authenticated and moderated |
| Key patterns | Geohash / quadtree / S2 cell index, neighbor-cell expansion, read replicas, derived read model, cell-level cache, change data capture to rebuild index |

## Functional boundaries

Core functions:

- `search(lat, lng, radius, filters?, limit)` returns nearby businesses sorted by distance, paginated.
- `getBusiness(id)` returns details.
- Business owners create, update and delete listings; changes appear in search within minutes.
- Variation: moving objects (drivers, friends) that report location every few seconds and must be findable within seconds.

Out of scope:

- Personalized ranking, reviews, photos, ads (see [Recommendation System](../15-recommendation-system/)).
- Routing, ETA and map tiles (see [Maps & Navigation](../06-maps-navigation/)).
- Matching and dispatch (see [Ride Dispatch](../10-ride-dispatch/)).
- Free-text search over names (combine with [Search / Autocomplete](../11-search-and-autocomplete/)).

## Acceptable NFR (design assumptions)

| Item | Assumption |
|---|---|
| Users | 100 M DAU, 5 searches/user/day |
| Read traffic | 500 M searches/day ≈ 5,800/s average, **~20,000/s peak** (×3–4) |
| Businesses | 200 M records, ~1 KB each ≈ 200 GB in the source of truth |
| Writes | ~100,000 business edits/day ≈ 1–2/s average; batch imports possible |
| Latency | Search p99 < 200 ms server-side; `getBusiness` p99 < 50 ms |
| Freshness | Business edits visible in search ≤ 10 minutes (next-day was acceptable in many products; minutes is our target) |
| Availability | 99.99% for search; edits may queue during outages |
| Radius | 0.5, 1, 2, 5, 20 km options; default 5 km; return up to 50 results per page |
| Moving objects (variation) | 5 M active drivers reporting every 5 s ≈ 1 M updates/s; visible within 5–10 s |

These numbers drive the main line; they are not a product SLA.

## Core model

| Concept | Meaning |
|---|---|
| Business | Source-of-truth record: id, name, lat, lng, category, status, version |
| Cell | A region of the map identified by a key (geohash string, quadtree node, S2 cell id) at a given precision |
| Geo index | Derived mapping `cell → [business_id]` (optionally with lat/lng for distance filtering) |
| Search window | The set of cells that covers the search circle: the center cell and its neighbors at a chosen precision |
| Location update | For the variation: `(object_id, lat, lng, ts)` that replaces the previous position |

## Target architecture map

```mermaid
flowchart LR
    U[Mobile client] --> LB[Load Balancer]
    LB --> LBS[Location-based Service, stateless]
    LBS --> Cache[(Cell cache)]
    LBS --> GeoR[(Geo index read replicas)]
    LBS --> BizCache[(Business detail cache)]
    Owner[Business owner] --> BizAPI[Business Service]
    BizAPI --> BizDB[(Business DB, primary)]
    BizDB -->|CDC / outbox| Indexer[Index builder]
    Indexer --> GeoP[(Geo index primary)]
    GeoP --> GeoR
```

Pressure chain to re-derive the map:

```text
SQL scan over lat/lng → two 1-D indexes cannot answer a 2-D query
→ Map 2-D to cells (geohash / quadtree / S2)
→ Boundary misses → search neighbor cells, filter by true distance
→ Uneven density → choose precision by radius or adaptive cells
→ 20k QPS read → stateless service + read replicas + cell cache
→ Edits must show up → separate source of truth from derived index, CDC
→ Moving objects at 1M updates/s → in-memory cell index with TTL, sharded by cell
→ Stop
```

## Core invariants

1. The geo index is derived from the business table; it can be rebuilt from it at any time.
2. Every search covers all cells that intersect the search circle, so boundary-adjacent businesses are not missed.
3. Results are filtered and sorted by real distance (haversine) after cell lookup.
4. An edit carries a version; the index applies only newer versions, so out-of-order events cannot resurrect old locations.
5. For moving objects, a position older than its TTL is not returned.

## Core topics

- Why two B-tree indexes on latitude and longitude are not enough.
- Geohash precision, prefix property, neighbor expansion, and its boundary problems.
- Quadtree adaptive subdivision and in-memory build time.
- S2 / H3 style cells and region coverings.
- Read scaling: replicas, caching by cell, sharding (or not) by region.
- Freshness via CDC and versioned upserts.
- Moving objects: write rate, in-memory index, TTL, update suppression.

## Completion criteria

Without the documents, you can:

- Estimate peak QPS and index size and conclude the index fits in memory.
- Explain why a geohash prefix query needs the 8 neighbors and how precision follows radius.
- Compare geohash, quadtree and S2 with one advantage and one cost each.
- Draw the read path and the edit path with the derived index.
- Explain how a closed business disappears and how long it can linger.
- Adapt the design to 1 M location updates/s for moving objects.

## Links

- [Index and query path](../../../03-data-and-storage/04-index-and-query-path/README.md)
- [Source of truth and derived view](../../../03-data-and-storage/05-source-of-truth-and-derived-view/README.md)
- [Read scaling and derived read model](../../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md)
- [Cache read path](../../../05-general-design-patterns/01-cache-read-path/README.md)
- [Hotspot and cross-shard operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md)

## Directory

```text
README.md
01-proximity-service-the-main-line-of-progressive-design.md
02-proximity-service-review-and-practice.md
optional/
  optional-spatial-index-comparison.md
PARKING-LOT.md
REVIEW.md
```
