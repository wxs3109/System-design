# Optional: spatial index comparison

Review [spatial indexing](../01-proximity-service-the-main-line-of-progressive-design.md#4-pressure-2-d-query-on-1-d-indexes--map-space-to-cells) before this exercise.

## 1. Geohash details

- Encoding: alternate longitude and latitude bits (longitude first), 5 bits per base32 character. Length $n$ has $5n$ bits.
- Prefix property: a shorter prefix is a containing cell. So `LIKE '9q8yy%'` or a range scan over a sorted key returns everything in that cell — works in any B-tree, sorted key-value store, or Redis sorted set (Redis GEO stores a 52-bit geohash as the sorted-set score).
- Neighbors: computed by bit manipulation or lookup tables; must wrap longitude at ±180° and handle the poles.
- Distortion: cells are rectangles in degrees; at 60° latitude a cell is half as wide in meters as at the equator. Precision choice by radius should account for latitude in high-latitude markets.

## 2. Quadtree details

- Build: insert all points; split a node when it exceeds the leaf capacity (e.g. 100). Cap depth and allow overflow for coincident points.
- k-nearest: best-first search over nodes using a priority queue of minimum distance to each node's box; stops when the k-th result is closer than the next box.
- Updates: insert/delete in a leaf, split or merge as needed. With rare edits, a common pattern is an immutable tree rebuilt every few minutes and swapped atomically on each server, with a small delta structure for recent edits.
- Server startup: loading 200 M points and building takes minutes; do rolling restarts and keep a snapshot to load from.

## 3. S2 and H3

| Property | S2 | H3 |
|---|---|---|
| Shape | Quadrilateral cells on cube faces | Hexagons (plus 12 pentagons) |
| Ids | 64-bit integer, Hilbert order: nearby ids usually nearby in space | 64-bit integer per resolution |
| Hierarchy | Exact: each cell has 4 children | Approximate: children do not tile the parent exactly |
| Strength | Region coverings with mixed levels, precise containment | Mostly six neighbors per cell, good for aggregation and smoothing (pricing, supply/demand) |
| Used by (examples) | Google systems, MongoDB 2dsphere, Foursquare | Uber-originated, analytics and dispatch grids |

## 4. R-tree and database extensions

PostGIS (GiST R-tree) and similar engines index bounding boxes of arbitrary shapes and answer `ST_DWithin` and k-nearest queries directly. Excellent when the dataset fits one database and polygon queries matter; at 20k QPS you still need read replicas, and moving objects at high write rates stress the tree.

## 5. Choosing

| Need | Prefer |
|---|---|
| Simple, cacheable, any storage | Geohash |
| Strong density variation, k-nearest | Quadtree (in memory) |
| Precise coverings, polygons, global correctness | S2 |
| Uniform grid for aggregation, moving supply/demand | H3 |
| Rich geometry in one DB | PostGIS R-tree |

Back to the [main line](../01-proximity-service-the-main-line-of-progressive-design.md#4-pressure-2-d-query-on-1-d-indexes--map-space-to-cells).
