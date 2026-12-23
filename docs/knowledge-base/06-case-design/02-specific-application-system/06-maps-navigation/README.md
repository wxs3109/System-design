# Designing maps and navigation

## Case portrait

| Dimensions | Focus |
|---|---|
| Primary Archetype | Geospatial Query / Realtime Stream |
| Core Invariants | Map, road network, and index versions must be identifiable; route calculations must be based on internally consistent versions of the data |
| Quality attribute priority | Low Latency → Availability → Traffic Freshness |
| Traffic / Data Shape | Massive map tile reading, expensive route query, high-frequency location and traffic updates |
| Failure strategy | Real-time traffic failure can be degraded to historical traffic or static routes; weak networks can use offline maps |
| Security Boundary | Location Privacy, API Key Abuse, Location History Retention, and Data Poisoning |
| Key Patterns | Map Tiles, CDN, Geospatial Index, Hierarchical Routing, Stream Aggregation, Versioned Dataset |

## Functional boundaries
- The basic version completes map tile display, location search and static road network path planning.
- Real-time traffic, dynamic ETA and offline maps are used as evolved versions, reusing the same versioned map and road network model.

## Service targets and sizing assumptions

- Designed for global peaks of 10,000,000 Tile Request/s (primarily hitting CDN), 200,000 Place Query/s, 100,000 Route Query/s and 2,000,000 Location Event/s.
- Map tiles are provided through CDN, with cache hit time of P99 < 100 ms and monthly availability of 99.99%.
- Route API monthly availability target 99.95%; normal intra-city route query P95 < 1 second, ultra-large range query uses Deadline and allows explicit approximate or degraded results.
- Only compatible map, road network and traffic versions can be used for a route calculation, and unverified versions should not be mixed.
- Ordinary map editing can enter the published Snapshot within 24 hours; emergency road closures will take effect within 5 minutes through Versioned Overlay.
- After entering the real-time traffic version, major road events will enter the routing within 2 minutes; when the stream processing fails, it will fall back to historical traffic or static routes.

## End-to-end request flow

1. Validate road data, place records, imagery and edits for schema, topology, usage rights and quality. Store each accepted dataset as a versioned snapshot.
2. Build tiles, place and geocoding indexes, routing graphs and shortcuts from compatible snapshots. Tag every artifact with a dataset version.
3. After coverage and routing regression tests, switch the release manifest atomically. Include the version in CDN keys so older clients can finish using a consistent release.
4. The client selects tiles by viewport and zoom. Serve static bytes through the CDN; the control API supplies configuration, version and access policy.
5. Retrieve place candidates by text and geography. Rank by distance, language and business rules. Include the data version and freshness in results.
6. Snap endpoints to a compatible road graph. Find candidate routes and estimate travel time using road restrictions, static weights and the traffic overlay.
7. Ingest location events on a dedicated stream. Group them by road segment and event time, then publish traffic estimates with confidence, version and expiry.
8. Reroute when the expected time saving exceeds the switching threshold or when the route becomes invalid. If live traffic fails, use historical or static travel times without ignoring known closures.
9. Publish urgent closures as audited overlays, then incorporate them into a later snapshot before retiring the overlays.

## Core topics
- Map Fact, Edit Validation, Snapshot, Release Manifest, Compatibility Window and Rollback.
- Vector / Raster Tile, multi-level scaling, Generalization, versioned Cache Key and CDN.
- Geocoding, Reverse Geocoding, Place Index, Nearby Search, Language and Ranking.
- Road Graph, Turn Restriction, Map Matching, Dijkstra/A*, hierarchical graphs and precomputation.
- Graph partitioning, cross-partition queries, deadlines, approximate paths, partial results and overload protection.
- Location Event, Event Time, Map Matching, Traffic Aggregation, Confidence, TTL and ETA.
- Incident / Closure Overlay, incremental update, Reroute, Offline Map, weak network and version convergence.
- Location Privacy, Consent, Retention, API Key / Tenant Quota and data poisoning protection.

## Essential data and ownership

| Data | Roles | Consistency Focus |
|---|---|---|
| Map Fact / Edit | Authoritative inputs such as roads, locations, boundaries, etc. | Source, version, review status and change history traceability |
| Dataset Snapshot / Release Manifest | A set of release boundaries that are compatible with Artifacts | Atomic switching, rollback; no unverified versions mixed in one request |
| Tile Artifact | Immutable Derived Asset displayed on the map | Dataset Version enters the Cache Key and can be reconstructed by Snapshot |
| Place / Geocoding Index | Text and spatial retrieval structure | Associated with Map Fact version; supports incremental construction and full reconstruction |
| Routing Graph / Shortcut | Static topology and weights for path planning | Turn Restriction correct with partition boundaries; version compatible |
| Raw Location / Probe Event | Short-term input for real-time traffic | Event Time, Precision, Consent, Retention and De-Identification |
| Traffic State / Incident Overlay | Dynamic road segment weighting and road closures with TTL | Road Segment + Dataset Version alignment; recording Confidence and Freshness |
| Navigation Session | Current Route Version, progress and Reroute Cursor | Short-term state, recoverable; only exposed to authorized Clients |

## Key trade-offs

- Raster Tile's rendering results are stable and CDN-friendly, but styles and language variations will enlarge storage; Vector Tile allows Client to render flexibly, but increases device computing and data exposure.
- Publish full Snapshots more frequently to improve map freshness, but also increase Build/Validation costs and Cache Churn; Emergency Overlay can take effect quickly, but must eventually be merged back into the authoritative Snapshot.
- Online search of the complete road map can use the latest weights, but it is difficult to meet global low latency; hierarchical graphs and pre-computation significantly reduce query costs, but require incremental repair or rollback in the face of road changes.
- Smaller Graph Partition is easy to expand horizontally, but increases cross-partition Fan-out and boundary path errors; hierarchical Ownership and Deadline-aware Merge need to be designed together.
- The denser the real-time location sampling, the newer the Traffic Estimate, but the higher the device power, Ingestion cost and Privacy risk; adaptive sampling and aggregation should be based on road importance, speed and confidence.
- Forcing to wait for all Graph Shard returns improves optimality but increases Tail Latency; it is often more useful to return marked approximate routes or static routes under an explicit deadline.
- Server-side Routing facilitates the use of real-time global data, and Offline Client Routing is more reliable when the network is disconnected; the two must share compatible Dataset / Rule Version to explain the difference.

## Interview questions

- How quickly does a road closure affect ongoing navigation?
- If tile generation succeeds but the routing graph build fails, how do you keep clients on a consistent release?
- Route Query spans multiple Graph Partitions and one of them times out. Should it return an approximate route, the old route, or fail?
- How will ETA, Reroute and map display be degraded respectively when Traffic Stream is delayed for ten minutes?
- An incorrect overlay has affected a large number of Sessions. How to roll back and allow Clients to converge quickly?
- How to aggregate reliable traffic speeds without long-term preservation of individual trajectories?

## Design exercises in order

1. Map Fact, Edit Workflow, Snapshot, Artifact Build, Publish and Rollback;
2. Tile, Zoom/Generalization, CDN, Versioning and Offline Package;
3. Place/Geocoding Index, Nearby Search, Ranking and API Quota;
4. Road Graph, Partition, Hierarchical Routing, Deadline, ETA and Reroute;
5. Location Stream, Traffic / Incident Overlay, Privacy, Recovery and Multi-region.
