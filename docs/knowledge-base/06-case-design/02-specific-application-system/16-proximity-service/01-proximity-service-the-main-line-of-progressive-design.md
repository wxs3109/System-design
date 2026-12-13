# Proximity Service: the main line of progressive design

This is the only must-read knowledge line. Each step answers:

> Pressure or failure → Why the current design fails → Minimal new mechanism → Guarantee obtained → Cost and boundary

Assumptions are fixed in the [README](README.md#acceptable-nfr-design-assumptions).

## 1. Fix the contract

```text
GET /v1/search/nearby?lat=37.7764&lng=-122.4172&radius=5000&category=cafe&limit=20&cursor=...
→ { businesses: [ { id, name, lat, lng, distance_m } ... ], next_cursor }

GET  /v1/businesses/{id}
POST /v1/businesses            (owner)
PUT  /v1/businesses/{id}       (owner, with If-Match version)
DELETE /v1/businesses/{id}     (owner or moderator)
```

Decisions:

- Search returns ids, coordinates and distance only; details come from `getBusiness` (or a batched call). This keeps the search result small and cacheable separately from details.
- Pagination uses a cursor that encodes the last `(distance, id)` so pages are stable even when two businesses share a distance. See [Stable ordering and cursor pagination](../../../02-core-concepts/10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md).
- Search is eventually consistent with edits (≤ 10 minutes); `getBusiness` reads the latest detail from cache or DB.
- The client should round coordinates it logs; the server does not store raw user coordinates with user ids.

## 2. Estimates that change decisions

| Quantity | Calculation | Result | Decision |
|---|---|---|---|
| Peak search QPS | 100 M × 5 / 86,400 × ~3.5 | ≈ 20,000/s | One DB cannot serve it; but stateless service + replicas can |
| Write QPS | 100k/day | ≈ 1–2/s | Writes are negligible → optimize for reads, accept async index |
| Business table | 200 M × 1 KB | 200 GB | Fits a single primary with replicas; sharding not required by size |
| Geo index entries | 200 M × (8 B id + 8 B cell + 8 B lat/lng) ≈ 24 B | ≈ 5 GB (×2 for overhead ≈ 10 GB) | **Fits in memory on one machine** → replicate the whole index instead of sharding it |
| Per-replica throughput | ~5,000 searches/s each (each search reads ~9 cells + distance filter) | 4 replicas at peak, 6–8 with headroom and AZ spread | Read replicas, not shards |

The key insight: the index is small (GBs) and writes are tiny; the problem is read QPS and latency. That pushes toward full replication of the index, not partitioning.

## 3. Minimal system: SQL range scan

```sql
SELECT id, lat, lng FROM business
WHERE lat BETWEEN :lat - :dLat AND :lat + :dLat
  AND lng BETWEEN :lng - :dLng AND :lng + :dLng;
```

With a B-tree on `lat` and one on `lng`, the database uses one index and then filters, or intersects two large sets. A 5 km band of latitude across the whole globe contains millions of rows. It works for 10,000 businesses, not for 200 M at 20,000 QPS.

Why it fails: two 1-D indexes cannot answer a 2-D proximity query efficiently. We need a key that keeps nearby points close together in one dimension. See [Index and query path](../../../03-data-and-storage/04-index-and-query-path/README.md).

## 4. Pressure: 2-D query on 1-D indexes → map space to cells

### Option A: Geohash (simple, default for interviews)

Geohash interleaves latitude and longitude bits and encodes them in base32. Each extra character subdivides the cell into 32. Shared prefix ⇒ same larger cell.

| Length | Cell size (approx., at equator) | Typical radius served |
|---|---|---|
| 4 | 39 km × 19.5 km | 5–20 km (the 19.5 km side limits it) |
| 5 | 4.9 km × 4.9 km | 0.6–5 km |
| 6 | 1.2 km × 0.6 km | ≤ 0.6 km |
| 7 | 153 m × 153 m | ≤ 150 m |

Index: a table `geohash_index(geohash6, business_id)` (or store geohash at length 6 and query prefixes). For radius $r$, pick the longest length whose cell is at least $r$ in its **smaller** dimension, so the circle fits within the center cell plus its 8 neighbors. East–west cell width shrinks with cos(latitude) (a length-5 cell is ~2.4 km wide at 60° N), so compute the precision from the cell size at the query latitude, or drop one level at high latitudes; a 5 km radius is slightly larger than a length-5 cell (4.9 km) even at the equator, so a correct 5 km search uses length 4 (more candidates, removed by the distance filter) or queries a 5×5 block at length 5.

### Boundary problems and the fix

1. Two points a meter apart can sit in cells with no common prefix (e.g. across the equator or prime meridian, or any cell edge).
2. A point near the edge of the center cell has neighbors in the adjacent cell.

Fix (invariant 2): always query the center cell **and its 8 neighbors**, then compute the true distance and drop points outside the radius (invariant 3).

```mermaid
flowchart TD
    Q["search(lat, lng, 5 km)"] --> P["precision: geohash length 4 (or 5 with a 5×5 block)"]
    P --> C["center cell 9q8y + 8 neighbors"]
    C --> L["lookup business ids in 9 cells"]
    L --> F["haversine filter: keep distance ≤ 5 km"]
    F --> S["sort by distance, take limit"]
    S --> R{"fewer than limit results?"}
    R -->|yes, expand| P2["shorter geohash (bigger cells) or more rings"]
    R -->|no| Out[return page]
```

Not enough results (desert)? Expand by using a shorter geohash or by adding a ring of neighbors, up to the maximum radius the product allows.

### Option B: Quadtree (adaptive)

Recursively split a square into four children until each leaf holds at most, say, 100 businesses. Dense cities get deep small leaves; oceans stay as one big leaf.

- Search: find the leaf containing the point, then walk to neighboring leaves until enough results.
- Memory: 200 M / 100 ≈ 2 M leaves; with internal nodes ≈ 2.7 M nodes × ~100 B ≈ under 1 GB, plus the 200 M ids (~1.6 GB) — fits in memory.
- Build: from the full table at startup, minutes for 200 M points. Updates touch a leaf and may split it; concurrent updates complicate a shared in-memory tree, so servers typically rebuild or apply changes in batches.

### Option C: S2 / H3 style cells

S2 projects the sphere onto a cube and orders cells on each face with a Hilbert curve; cell ids are 64-bit integers, and a "region coverer" returns a small set of cells (of mixed levels) that cover any circle. H3 uses hexagons, whose neighbors are all equidistant. Both avoid geohash's distortion near the poles and its arbitrary neighbor jumps. Cost: libraries and concepts are less familiar; region covering is computed per query.

### Decision

Geohash with neighbor expansion is the interview default: easy to explain, easy to store in any database or key-value store, easy to cache by cell. Mention the quadtree for adaptive density and S2/H3 for precise coverage at scale. Full comparison: [optional: Spatial index comparison](optional/optional-spatial-index-comparison.md).

## 5. Pressure: uneven density → precision by radius and result count

A 5 km circle in Manhattan may contain 50,000 restaurants; in Nevada, three.

- Dense area: limit by category filter first and return only the nearest `limit` results. Do not truncate a cell's list to a fixed number of candidates (e.g. the first 2,000): that silently drops nearer businesses and breaks invariant 3. Instead search **nearest first**: start with fine cells (length 6 or 7) around the point and add rings until `limit` results lie within a distance $d$ such that every unsearched cell is farther than $d$; only then stop. A 5 km search in Manhattan therefore never touches the full 5 km of candidates when the user asks for the nearest 20. Later pages continue from the cursor's distance.
- Sparse area: expand radius in steps (ring by ring) until `limit` or the max radius.
- Quadtree handles this naturally; geohash needs the explicit rules above. That is the most honest reason to prefer an adaptive index.

## 6. Pressure: 20,000 QPS and p99 < 200 ms → scale reads

### Stateless service + replicated index

```mermaid
flowchart LR
    LB[Load Balancer] --> S1[LBS 1]
    LB --> S2[LBS 2]
    LB --> SN[LBS N]
    S1 --> R1[(Geo replica AZ-a)]
    S2 --> R2[(Geo replica AZ-b)]
    SN --> R3[(Geo replica AZ-c)]
    P[(Geo primary)] --> R1
    P --> R2
    P --> R3
```

- The Location-based Service (LBS) is stateless; scale it behind the load balancer.
- The geo index (≈ 10 GB) is replicated whole: every replica can answer every search, so no cross-shard fan-out. Read replicas absorb the 20,000 QPS. See [Read scaling and derived read model](../../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md).
- Alternative: each LBS holds the full quadtree in its own memory (no network hop). Startup needs a snapshot; updates arrive by a change stream.

### Sharding: when and how

Shard only if the index outgrows memory (e.g. you add rich attributes) or the region is legally separated. Shard by **geography** (region or top-level cell), not by business id — otherwise every search fans out to all shards. Geographic shards are uneven (Tokyo vs Antarctica), so assign multiple small regions per shard and keep a directory. Searches near a shard edge must query two shards. See [Shard key and routing strategy](../../../02-core-concepts/08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md).

### Caching

- Cache key: `(geohash_cell, category)` → list of `(business_id, lat, lng)`. Not `(lat, lng, radius)`: raw coordinates almost never repeat, so hit rate would be near zero. Snapping to cells makes nearby users share entries.
- TTL: a few minutes, matching the freshness target; invalidated by index updates for the affected cells.
- Business detail cache: `business_id → detail`, read-through, invalidated on edit. This is the classic [Cache read path](../../../05-general-design-patterns/01-cache-read-path/README.md).
- Hot cells (stadium, Times Square at New Year): cached per LBS process in addition to a shared cache, so a hot key does not hit one cache node; see [Hotspot and cross-shard operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md).

Latency budget at p99 (200 ms): LB + LBS ~10 ms, 9 cell reads from cache/replica in parallel ~20–40 ms, distance filter and sort for a few thousand candidates < 5 ms, detail batch fetch ~20–40 ms. Comfortable margin; the risk is tail latency of fan-out, mitigated by caching and hedged reads on replicas.

### Multi-region

Deploy LBS and index replicas in each major region; route users by DNS / latency. Business writes go to one primary region (they are rare); replicas in other regions lag seconds to minutes, which fits the freshness target.

## 7. Pressure: edits must appear in search → derived index with CDC

The business table is the source of truth; the geo index is a derived view (invariant 1). How do edits reach it?

| Option | Freshness | Risk |
|---|---|---|
| Synchronous dual write (DB + index in request) | Instant | Partial failure: DB committed, index write failed → inconsistent |
| Transactional outbox / CDC → indexer | Seconds | Needs a pipeline; out-of-order events |
| Nightly batch rebuild | ~24 h | Too stale for our target; but still useful as a full reconciliation |

Choice: CDC (or outbox) events → indexer → upsert geo index, plus a periodic full rebuild to fix drift. See [Reliable event publishing path](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md) and [Source of truth and derived view](../../../03-data-and-storage/05-source-of-truth-and-derived-view/README.md).

Move of a business: delete from old cell, insert into new cell, atomically per business in the index. Each event carries the business version; the indexer ignores versions ≤ the one it has (invariant 4), so a late "old location" event cannot move the pin back.

Deletion / closure: the indexer removes the entry; cached cells may still show it until their TTL expires (≤ minutes). For legal takedowns, purge the affected cell cache keys explicitly.

## 8. Variation: moving objects (drivers, friends nearby)

Pressure: 5 M drivers every 5 s ≈ 1 M updates/s; a position older than ~30 s is useless. The business design (DB + CDC + replicas) cannot absorb this.

Changes:

1. **In-memory index, no durable history on the hot path.** Store `cell → set(driver_id)` and `driver_id → (lat, lng, cell, ts)` in an in-memory store (e.g. Redis with sorted sets or its GEO commands, which are geohash-based). Persistence of location history, if needed, goes asynchronously to a stream for analytics.
2. **Shard by cell** (city or geohash prefix), because both updates and queries are local; 1 M updates/s across ~50 shards ≈ 20k/s each (dense cities need several shards, so map small cells to shards through a directory rather than one city per shard). A driver crossing a shard boundary is removed from the old shard and added to the new one; a query near a boundary reads both shards, and TTL filtering hides a stale duplicate left by a failed removal.
3. **TTL / timestamp filtering** (invariant 5): entries without an update in 30 s are dropped or ignored.
4. **Cell change only on boundary crossing**: most updates only refresh `ts` and coordinates; moving between cells is a remove + add.
5. **Update suppression**: clients send only when moved > 50 m or every N seconds; this halves write load cheaply.
6. **Query by snapshot**: a rider query reads the center cell + neighbors from the in-memory shard, filters by distance and freshness.

```mermaid
sequenceDiagram
    participant D as Driver app
    participant G as Location gateway
    participant S as Cell shard (in-memory)
    participant R as Rider search
    D->>G: (id, lat, lng, ts) every 5 s
    G->>S: upsert position, move cell if changed
    R->>S: nearby(lat, lng, 2 km)
    S-->>R: drivers with ts > now - 30 s, sorted by distance
```

Failure: losing a shard loses current positions for a city; drivers re-report within 5 s, so the index self-heals — no replication needed for correctness, only for availability during those seconds. Matching, dispatch and fairness belong to [Ride Dispatch](../10-ride-dispatch/).

## 9. Failure windows

| Event | User-visible result | Recovery |
|---|---|---|
| One geo replica down | None; LB routes to others | Replace, resync from primary snapshot |
| Index pipeline stalled | New/edited businesses not visible; closed ones still shown | Alert on lag; backlog replays on recovery; nightly rebuild as safety |
| Cache cluster down | Higher latency, replicas take full load | Size replicas for cache-miss peak, or shed low-priority traffic |
| Primary business DB down | Edits fail or queue; search unaffected | Failover |
| Out-of-order CDC events | Without versions, a moved business may jump back | Versioned upserts |
| Moving-object shard down | No drivers shown in that city for ~5–10 s | Re-reports refill the index |

## 10. Where to stop

The design is complete when: the geo index (geohash or quadtree) is derived from the business table, searches cover neighbor cells and filter by true distance, reads are served by stateless services with replicated in-memory index and cell-level caches, edits flow through CDC with versions, and the moving-object variation uses sharded in-memory cells with TTL.

Parked: relevance ranking, polygon queries, routing ETA, privacy features like approximate location sharing. See [Parking Lot](PARKING-LOT.md).

Next: close this document and do [Review and Practice](02-proximity-service-review-and-practice.md).
