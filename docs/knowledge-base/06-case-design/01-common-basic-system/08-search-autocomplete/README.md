# Design Search Autocomplete

Serve prefix suggestions at a million requests per second while publishing trends within five minutes and removing blocked entries within 60 seconds. The [end-user search product](../../02-specific-application-system/11-search-and-autocomplete/README.md) is a separate case.

Start with the assumptions here. Follow the [design walkthrough](01-search-autocomplete-the-main-line-of-progressive-design.md), then try the [closed-book exercises](02-search-autocomplete-review-and-practice.md).

Optional: [Trie, top-K and index layout](optional/optional-trie-topk-and-index-layout.md), [Trends, removal and personalization](optional/optional-trends-removal-and-personalization.md). Parked: [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#2-functional-scope); [Service targets](#3-non-functional-assumptions) |
| Estimation | [Keystrokes and index size](01-search-autocomplete-the-main-line-of-progressive-design.md#2-estimates-that-change-decisions) |
| API and Data Model | [Suggestion API](01-search-autocomplete-the-main-line-of-progressive-design.md#1-requirements-and-the-contract); [Index model](#4-core-model) |
| High-Level Architecture | [Build and serving paths](#5-target-architecture-map) |
| Deep Dive | [Subtree top-K](01-search-autocomplete-the-main-line-of-progressive-design.md#4-pressure-latency-at-scale--precomputed-top-k-in-a-trie); [Hot prefixes](01-search-autocomplete-the-main-line-of-progressive-design.md#6-pressure-hot-prefixes-and-keystroke-volume); [Removals](01-search-autocomplete-the-main-line-of-progressive-design.md#8-pressure-a-harmful-suggestion-must-vanish-in-60-s) |
| Trade-offs and Extensions | [Ranking, freshness and distribution](01-search-autocomplete-the-main-line-of-progressive-design.md#11-trade-offs) |

## 1. Case portrait

| Dimension | Agreement in this case |
|---|---|
| Primary archetype | Read-heavy precomputed derived view served from memory, rebuilt by an offline/stream pipeline |
| Core invariants | A response is computed from one pinned base index, trend overlay and blocklist version; the same versions and context give the same candidates; a removed suggestion disappears from every serving path within 60 s; serving never depends on the build pipeline being healthy |
| Quality-attribute priority | Safety of suggestions (removals) → latency → availability → freshness → relevance tuning |
| Traffic / data shape | Extremely read-heavy (1 M QPS), tiny responses, highly skewed (short prefixes are hot); writes are a batch/stream pipeline from query logs |
| Failure strategy | Serve the last validated version; degrade to cached or shorter-prefix results; empty suggestions are an acceptable failure, slow ones are not |
| Security boundaries | Query logs are personal data: de-identified, aggregated, thresholded (k-anonymity style), retained for a limited time; suggestions filtered for abuse, defamation and legal removals |
| Key patterns | Trie / prefix index with precomputed top-$K$, immutable snapshot + version pointer, replicated in-memory serving, CDN/browser caching, Lambda-style batch + streaming aggregation, blocklist overlay |

## 2. Functional scope

Core functions:

- `Suggest(prefix, locale, region, limit ≤ 10)` returns ranked completions.
- Full offline build from aggregated query logs and corpus signals (for example product titles for a shop).
- Incremental trending updates within five minutes.
- Removal of sensitive or legally required suggestions within 60 s across all serving paths.

Out of scope:

- Full-document search and ranking of results.
- Semantic or embedding retrieval, LLM-generated suggestions.
- Per-user model training (light personalization as a re-rank is optional).
- Spelling correction beyond a small optional fuzzy layer.

## 3. Non-functional assumptions

| Item | Assumption |
|---|---|
| Users | 200 M daily active users across locales |
| Query rate | 1,000,000 suggestion requests/s peak (each keystroke after debounce), ~140 k/s average (12 B requests/day; the peak includes regional prime-time overlap, news spikes and growth headroom) |
| Latency | Server P99 < 50 ms; target P50 < 10 ms in-service, so that the end-to-end typing feel stays under ~100 ms |
| Response | ≤ 10 suggestions, ~1 KB |
| Corpus | Distinct queries kept after thresholding: ~100 M per large locale, ~1 B total |
| Freshness | Trends in ≤ 5 min; full rebuild daily |
| Removals | ≤ 60 s across all servers and caches |
| Availability | 99.99% monthly; on index failure, serve the previous validated version |
| Privacy | Logs hold a pseudonym (a keyed hash whose key changes daily), not a user ID; minimum distinct-user threshold per suggestion, limited retention (for example raw logs 30 days) |

## 4. Core model

| Concept | Meaning |
|---|---|
| Query log event | (normalized query, locale, region, timestamp, daily pseudonym). The user ID is dropped at intake; the pseudonym is used only to count distinct users and never enters the aggregates or the index |
| Candidate | A normalized completion string with scores per locale/region |
| Score | Decayed frequency plus quality signals (click-through, freshness boost) |
| Index version | Immutable snapshot: prefix → top-$K$ candidates, per locale shard |
| Overlay | Small, fast-changing layers on top of a version: trending additions, blocklist |
| Context | Locale, region, optionally device or coarse personalization flags |

## 5. Target architecture map

```mermaid
flowchart TB
    U["Client with debounce + cache"] --> CDN["Edge cache"]
    CDN --> GW["Suggest API"]
    GW --> S["Suggest servers: in-memory index"]
    S --> V[("Version pointer")]
    Logs["Query logs"] --> Agg["Batch aggregation"]
    Logs --> Stream["Streaming trend counters"]
    Agg --> Build["Index builder"]
    Build --> Blob[("Snapshot store")]
    Blob --> S
    Stream --> Ov["Trend overlay"]
    Ov --> S
    Ops["Removal tool"] --> BL["Blocklist overlay"]
    BL --> S
    Ops -->|purge| CDN
```

## 6. Core invariants

1. Pin one version each of the base index, trend overlay and blocklist for the entire response. Return their combined version for debugging.
2. Filter merged candidates before caching. Cached results must expire within the remaining removal budget; a purge can shorten that delay.
3. A new version is published only after validation; the previous version stays loadable for rollback.
4. A suggestion appears only if it meets the minimum distinct-user threshold after filtering.
5. Serving reads never block on the build or streaming pipelines.

## 7. Core topics

- Trie with precomputed top-$K$ per node; memory sizing.
- Building from logs: batch aggregation, decay, thresholds.
- Snapshot distribution, versioning, rollback.
- Sharding and replication; hot prefixes; caching layers.
- Streaming trends and merge at query time.
- Removal fast path and privacy.

## 8. Completion standards

- Explain why precomputing top-$K$ per prefix beats searching subtrees at query time.
- Estimate index memory and server count.
- Trace a keystroke through client, edge, server and overlays.
- Trace a trending query and a removal request to effect.
- Explain what happens when a build is bad and when a server shard is down.

## 9. Links

- [Derived read models](../../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md), [source of truth vs derived view](../../../03-data-and-storage/05-source-of-truth-and-derived-view/README.md)
- [Index and query path](../../../03-data-and-storage/04-index-and-query-path/README.md)
- [Cache read path](../../../05-general-design-patterns/01-cache-read-path/README.md), [CDN and edge](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md)
- [Batch and streaming pipelines](../../../05-general-design-patterns/07-batch-and-streaming-data-pipeline/README.md), [event streaming](../../../04-Infrastructure-Components/07-event-streaming-platforms/README.md)
- [Hot spots](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md), [tail latency](../../../02-core-concepts/02-latency-throughput-and-tail-latency/README.md)
- End-user product: [Search and Autocomplete](../../02-specific-application-system/11-search-and-autocomplete/README.md)

For a worked failure analysis, see the [design review](REVIEW.md).
