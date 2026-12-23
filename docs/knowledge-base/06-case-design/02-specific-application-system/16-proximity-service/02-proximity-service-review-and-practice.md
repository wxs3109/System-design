# Proximity Service: review and practice

Read the [Progressive Design Mainline](01-proximity-service-the-main-line-of-progressive-design.md), close it, then answer from memory.

## 1. A 45-minute interview walkthrough

| Minute | What to do | Key sentences |
|---|---|---|
| 0–5 | Clarify | "Static businesses or moving objects? Radius options? Ranked by distance only? How fresh must edits be?" Fix 100 M DAU, 20k peak QPS, 200 M businesses, ≤ 10 min freshness. |
| 5–9 | Estimate | 20k QPS reads vs ~2/s writes; index ≈ 10 GB fits in memory. "Replicate, don't shard." |
| 9–12 | API | Search returns ids + distance with cursor; details separate; versioned edits. |
| 12–15 | Naive | lat/lng range query; why two 1-D indexes fail. |
| 15–24 | Spatial index | Geohash precision table, prefix property, 8 neighbors + haversine filter, expansion for sparse areas. Quadtree and S2 as alternatives. |
| 24–32 | Read scaling | Stateless LBS, index replicas per AZ, cache by cell (not by raw coordinates), detail cache, hot cells, latency budget. |
| 32–37 | Edits | Source of truth vs derived index, CDC/outbox, versioned upserts, deletion window, nightly rebuild. |
| 37–43 | Moving objects | 1 M updates/s, in-memory sharded cells, TTL, update suppression, self-healing. |
| 43–45 | Wrap up | Failure table and parked items. |

## 2. Follow-up questions with model answers

**Q1. Why do you query the 8 neighbors?**
A point near the edge of the center cell may have its nearest neighbors in adjacent cells, and two close points can share no geohash prefix at all. Querying the center + 8 neighbors at a precision where both cell sides are at least the radius guarantees the circle is covered; distance filtering removes the extra corners.

**Q2. How do you choose the geohash length?**
From the radius: pick the longest geohash whose cell is still at least about the radius wide measured on the cell's smaller side and at the query latitude (5 km → length 4 near the equator, or length 5 with a verified 5×5 cover, 1 km → length 5, 0.5 km → length 6). Too long → the circle spans beyond the 3×3 block; too short → thousands of irrelevant candidates.

**Q3. Geohash or quadtree?**
Geohash: stateless, storable in any DB, easy to cache and shard by prefix; fixed cell sizes struggle with density variation. Quadtree: adapts to density and makes "k nearest" natural; lives in memory, needs rebuild time and careful concurrent updates. For read-heavy static data with rare edits, both are fine; I default to geohash and mention quadtree when density matters.

**Q4. Why not cache by (lat, lng, radius)?**
Raw coordinates almost never repeat, so the hit rate is ~0. Snapping to cells lets all users in a cell share an entry; per-user distance filtering is cheap on the cached candidate list.

**Q5. Would you shard the index?**
Not at 10 GB: full replicas avoid fan-out. If it grows or regulation demands it, shard by geography with multiple small regions per shard and a directory, and query every shard that intersects the search area. Never shard by business id.

**Q6. A restaurant closed; how long does it still appear?**
CDC lag (seconds) + cell cache TTL (minutes). If that is unacceptable for takedowns, purge the affected cell keys on delete.

**Q7. How is this different from the moving-drivers version?**
Write rate goes from ~2/s to ~1 M/s and data loses value in seconds. So: in-memory store, shard by cell, TTL instead of delete, no CDC pipeline on the hot path, and replicas only for availability because drivers re-report.

**Q8. How do you handle the poles and the 180° meridian?**
Geohash neighbor computation must wrap longitude and handle the poles; cells there are distorted. S2 avoids this by projecting onto a cube with a space-filling curve. In practice, use a tested library rather than hand-written neighbor math.

**Q9. How do you return "top 20 by rating within 5 km"?**
Candidate generation from cells, filter by distance, then rank by rating (or a score) in the LBS. If ranking becomes ML-based and personalized, it is a separate ranking service — out of scope here.

**Q10. How do you protect against scraping?**
Rate limit per user and IP, cap page size and total pages per query, require auth for deep pagination, monitor grid-like query patterns.

## 3. Common mistakes

- Two separate indexes on latitude and longitude presented as the solution.
- Querying only the center geohash cell; missing boundary results.
- Sorting by geohash order instead of real distance.
- Sharding by business id and fanning out every search.
- Caching by exact coordinates.
- Writing to DB and index in the same request without handling partial failure.
- Reusing the static-business design for 1 M location updates/s.
- Storing raw user locations with user ids in logs.

## 4. Variations

| Variation | What changes |
|---|---|
| Yelp-style with reviews and ranking | Add ranking service and review storage; proximity becomes candidate generation |
| Friends nearby (opt-in sharing) | Moving objects + privacy: precision reduction, visibility lists, pub/sub to friends instead of search |
| Ride hailing driver search | Moving objects + dispatch; see [Ride Dispatch](../10-ride-dispatch/) |
| Geofencing (notify when entering an area) | Inverse query: points against polygons; index the fences, test each update |
| Delivery zones (polygons, not circles) | Polygon covering with S2/H3 cells; point-in-polygon on candidates |

## 5. Self-check

1. From the NFRs, compute peak QPS and index size; what does the size imply?
2. Draw a geohash 3×3 block and a 5 km circle; is length 5 enough at the equator and at 60° N?
3. Give a case where the nearest business shares no prefix with the user.
4. How does a quadtree decide when to split? What does building it cost?
5. Draw the edit path from owner to search result; where can it lose or reorder events?
6. What is your cache key and TTL, and why?
7. What makes moving objects a different system?
8. Which failures change what users see, and for how long?

Passing standard: rebuild the architecture map and both paths in 10 minutes, and answer 6 of 8.
