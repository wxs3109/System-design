# Search Autocomplete: progressive design

Each step: pressure or failure → why the current solution fails → minimum new mechanism → guarantee → cost and boundary. Numbers come from the [README](README.md#3-non-functional-assumptions).

## 1. Requirements and the contract

Clarify:

1. **Source of suggestions.** Popular past queries (search box) or a catalog (product names)? Core: aggregated query logs, optionally blended with catalog titles.
2. **Matching.** Prefix of the whole query (`"new yo"` → `"new york weather"`). Mid-word and fuzzy matching are optional.
3. **Ranking.** By decayed popularity per locale/region; personalization optional.
4. **Freshness and safety.** Trends in 5 min; removals in 60 s.

### Latency budget

Does the deadline start at the keystroke or when the request leaves the client? For 100 ms from the last keystroke to display, budget 20 ms to coalesce keystrokes, 30 ms for the network round trip, 40 ms for serving and 10 ms to render. The 40 ms is the server's share of this budget, while the README's P99 < 50 ms is the outer server limit: at 50 ms the display takes about 110 ms, still close to the ~100 ms goal. Pass the [remaining deadline](../../../02-core-concepts/02-latency-throughput-and-tail-latency/03-latency-budget-deadline-and-critical-path.md) downstream. After 32 ms of server work, an optional lookup gets at most 8 ms, not another 40. On timeout return filtered base suggestions or an empty list.

API:

```text
GET /v1/suggest?q=new%20yo&locale=en-US&region=US&limit=8
→ 200 { version: "en-US/2026-12-13T02:00Z+t1734+b42", suggestions: ["new york weather", ...] }
```

- Prefix is normalized (Unicode NFKC, lowercase, collapse whitespace) by the same function used at build time.
- Empty list is a valid answer. On internal error, return an empty list fast rather than a slow error; the search box still works without suggestions.
- Public results can use `s-maxage=40, max-age=0`: the edge can reuse a response for 40 s, but the browser must revalidate. A session cache may reuse only the remaining freshness budget. A response already 35 s old has at most 5 s left, not a fresh 40 s. If age is unknown, do not reuse it.

## 2. Estimates that change decisions

| Quantity | Estimate | Decision |
|---|---|---|
| Keystroke traffic | 200 M DAU × ~10 searches × ~6 requests per search after debounce ≈ 12 B/day ≈ 140 k/s average | With peaks and growth, design for the stated 1 M/s peak |
| Cache hit potential | Short prefixes (1–3 chars) are a tiny set (for Latin scripts ~20 k 3-char prefixes) but a large share of requests | Edge and in-process caching absorb a big fraction |
| Index size | Per large locale 100 M queries × 25 B ≈ 2.5 GB of strings; prefix nodes ≈ several times that; up to 20 candidate IDs per node before filtering | Measure compressed node and list sizes. Replicate a locale only if both old and new snapshots fit during rollout. |
| Server throughput | In-memory lookup is microseconds; network and serialization dominate; say 30–50 k QPS per server | 1 M QPS ÷ 40 k ≈ 25 servers minimum; with caches absorbing ~50% and N+2 per region headroom, a few dozen to ~100 servers across regions |
| Log volume | 2 B search queries/day × ~100 B = 200 GB/day raw | Batch aggregation daily is cheap; streaming counters only for top changes |
| Build time | Aggregation and trie build over 1 B candidates in a distributed batch job: tens of minutes to a couple of hours | Daily full builds; trends cannot wait for them → streaming overlay |
| New strings | If 20% of 2 B daily searches are distinct new terms at 20 B each, that adds 8 GB/day before filtering | Estimate the retained vocabulary separately; only sufficiently popular terms enter the index |

Count requests, not completed searches. For example, 10 M users × 10 searches × 20 requests before coalescing gives 2 B requests/day, or about 23 k/s on average and 46 k/s at twice the average. Debouncing reduces the last factor.

Conclusions: **the design assumes a measured per-locale index fits in memory**, so serving is replicated in-memory lookups; **request volume, not data size, drives server count**; **freshness requirements are shorter than build time**, so a second, streaming path is needed.

## 3. Minimal design: query the log table

```sql
SELECT query, count FROM query_stats
WHERE query LIKE 'new yo%' AND locale = 'en-US'
ORDER BY count DESC LIMIT 10;
```

With a B-tree index on `(locale, query)`, the prefix range scan is efficient for long prefixes. For `"n"` it scans millions of rows and sorts them by count, every keystroke. At 1 M QPS, no database does this. The work is the same each time for the same prefix, which points to precomputation.

## 4. Pressure: latency at scale → precomputed top-K in a trie

### Mechanism

A trie is a tree in which each edge adds a character to the prefix. Store the top-$K$ completions of each subtree at its root. For a fixed limit, a request walks one edge per prefix character and reads the list in $O(n)$ time for a prefix of length $n$, regardless of subtree size. Serve `limit=5` from a longer list after filtering.

Build bottom-up: merge the best $K$ from each child plus the node’s own word, rank by the same frequency score and tie-breaker, and keep $K$. A discarded child candidate already has $K$ better candidates in that child alone. No keystroke updates the tree.

| Prefix | Example top matches |
|---|---|
| `n` | new york weather, netflix, news |
| `ne` | new york weather, netflix, news |
| `new` | new york weather, news, new balance |
| `new y` | new york weather, new york times |

Alternatives:

- **Search subtree at query time** with a heap: tiny index, but `"n"` touches millions of nodes.
- **Hash map prefix → top-K** for all prefixes up to length $L$ (for example 20): simplest serving (one lookup, trivially sharded by prefix hash, works in a key-value store); more memory because strings are repeated per prefix. Good choice when the serving layer is a generic key-value cache.
- **Elasticsearch completion suggester**: reuse an existing search cluster and its compact finite-state transducer (FST), a structure that shares matching paths. Unlike a general inverted index that maps words to documents, it is built for prefix lookup. A custom trie gives tighter control over snapshot rollout and memory but needs its own build pipeline.

Choice: trie or FST with top-$K$ per node held in memory per locale, built offline. Layout details in [Trie, top-K and index layout](optional/optional-trie-topk-and-index-layout.md).

### Guarantee and cost

Latency is bounded by prefix length. Cost: updates are expensive (changing one count may change top-$K$ lists along the whole path), so the structure is built offline and treated as immutable.

## 5. Pressure: the index must change → offline builds and versioned snapshots

### Mechanism

1. **Build:** retain the filtered log for 30 days. Aggregate by locale and region, select candidates and build an immutable index.
2. **Publish:** validate the snapshot before advancing its version pointer. Warm each replica before switching it to the new version.

- **Aggregation:** count by (normalized query, locale, region) with exponential time decay (for example half-life of 7 days) so older events carry less weight. Drop candidates below a minimum count of distinct users (privacy threshold) and apply quality filters. Count users by the daily pseudonym added at intake. A user gets a new pseudonym each day, so require the threshold within one day; adding up daily counts would count the same person many times.
- **If logs outgrow the batch window**, sample a fixed fraction of events for popularity estimates. This saves aggregation work but makes close rankings noisier and misses rare terms. Do not use extrapolated sample counts to pass a privacy threshold.
- **Build:** produce an immutable snapshot per locale; write to object storage with a version ID.
- **Validation:** size within bounds of the previous version, golden prefixes still return expected head queries, no blocklisted entries, sample latency test. Fail → keep the old version and alert.
- **Publish:** flip a version pointer (in a configuration service). Servers download, load in the background, warm, then switch atomically; the previous version stays on disk for rollback.

This is a [derived read model](../../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md); a rebuild needs the retained logs plus any earlier aggregate checkpoint used for decay.

### Invariant

Pin one base snapshot, one trend overlay and one blocklist version for each response. Servers in a fleet may differ by one version for minutes during rollout; that is acceptable because results stay internally consistent and include a combined version for debugging (`t1734` identifies the trend overlay and `b42` the blocklist in the example).

## 6. Pressure: hot prefixes and keystroke volume

### What fails

Every user typing starts with one or two characters, so `"a"`, `"th"`, `"we"` are the hottest keys. If the index were sharded by prefix, the shard holding `"t"` would melt.

### Mechanisms, from the edge inward

1. **Client:** debounce by waiting for a short pause (20 ms in the [latency budget](01-search-autocomplete-the-main-line-of-progressive-design.md#latency-budget)), cancel superseded requests and ignore late responses. Reuse fresh session results on backspace. Filter a shorter prefix’s list locally only if it was complete; its top five can omit the best match for a longer prefix.
2. **Edge/CDN cache:** responses are user-independent and keyed by `(prefix, locale, region, limit, version-bucket)` with a shared-cache TTL of ~40 s. Hot short prefixes are almost always edge hits.
3. **Replication, not prefix sharding:** since one locale's index fits in memory, each server holds the whole locale; any replica serves any prefix and load balancers spread traffic evenly. Shard by **locale** (and by prefix range only for a locale too large for one machine). If a split becomes necessary, choose unequal ranges from historical request counts, not one shard per letter. Replicate precomputed answers for prefixes spanning multiple ranges to avoid a fan-out on every first character.
4. **In-process cache** of top prefixes avoids even the trie walk.

See [hot spots](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md) and [CDN and edge](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md).

### Cost

Caching adds staleness: blocklist propagation (≤ 20 s) plus edge TTL (40 s) must fit the 60 s removal budget, so the TTL is derived from the budget; purges make removals faster but are best effort, so the bound must hold without them. If personalization is ever added, edge caching only applies to the non-personal part.

## 7. Pressure: trends need minutes, the build takes hours

### What fails

A breaking event makes `"earthquake <city>"` popular. The daily build shows it tomorrow.

### Mechanism: streaming overlay

- A stream processor (for example Flink or Kafka Streams) consumes the query log stream and keeps sliding-window counts (for example 5-minute and 1-hour windows) per (query, locale, region), using a heavy-hitters sketch (Count-Min Sketch plus a top-N heap, or Space-Saving) to bound memory.
- A query is **trending** if its short-window rate is far above its long-term baseline (ratio test with a minimum count and the same privacy threshold, counted by the same pseudonym).
- Every minute, the trend job emits a small overlay per locale: trending queries with boosted scores, typically thousands of entries. Servers pull it and build a small in-memory trie.
- **At query time**, merge: top-$K$ from the base index and from the overlay, re-rank by score, dedupe, cut to the limit.

Effect within 5 minutes: window (≤ 1–2 min to detect) + overlay publish (1 min) + edge TTL (40 s). The next daily build absorbs the query into the base index.

This is a batch + streaming split; see [batch and streaming pipelines](../../../05-general-design-patterns/07-batch-and-streaming-data-pipeline/README.md). Alternatives such as a fully streaming incremental trie make every update touch top-$K$ lists along a path under concurrency; it is rarely worth it.

### Risk

Trends are the main manipulation vector (bots issuing queries). Rate-limit and bot-filter log events before counting, require distinct-client thresholds, and apply the blocklist after the overlay. Details in [Trends, removal and personalization](optional/optional-trends-removal-and-personalization.md).

## 8. Pressure: a harmful suggestion must vanish in 60 s

### Mechanism

- A **blocklist** of exact queries and patterns (normalized), per locale, maintained by trust-and-safety and legal tooling. It is small (thousands to millions of entries).
- Changes publish to all servers through a push/pull configuration channel (target propagation ≤ 10–20 s).
- **Every server filters every result** against the blocklist after merging base and overlay. Because the top-$K$ list per node may lose entries, store $K = 20$ and return up to 10, so filtering rarely empties the list.
- **Caches:** propagation ≤ 20 s + edge TTL 40 s bounds staleness at 60 s; for urgent removals also issue a CDN purge of affected prefixes (all prefixes of the removed query, which is at most its length).
- The next build excludes blocklisted entries entirely (validation checks this).

Invariant: no path serves a blocklisted suggestion after publish + 60 s. Verification: a synthetic prober requests prefixes of recently removed queries from several regions and alerts on any hit.

## 9. Failures

| Failure | User-visible result | Handling |
|---|---|---|
| Bad build (empty or poisoned) | None if caught | Validation gate; rollback by moving the pointer back |
| Bad build that passed validation | Odd suggestions | One-step rollback; servers keep previous version on disk |
| Server or zone down | None | Route to healthy replicas; size surviving zones for peak traffic |
| Overlay pipeline down | Trends stale | Serve base + last overlay; overlay expires after e.g. 1 h so stale trends do not stick |
| Blocklist channel down | Suggestions may disappear | Require a freshness heartbeat for the applied version. If unconfirmed for 20 s, alert and return empty results until refreshed; old edge entries expire within another 40 s. |
| Overload | Slower responses | Shed load and return empty quickly; a missing suggestion is acceptable, a 300 ms one is not useful |
| Snapshot store down | New versions not loadable | Keep serving current version |

The serving tier has no runtime dependency on the build path, which is what gives 99.99%. See [graceful degradation](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md).

## 10. Final architecture

```mermaid
flowchart TB
    C["Client: debounce, cancel, session cache"] --> E["Edge cache, TTL 40 s"]
    E -->|miss| LB["Load balancer"]
    LB --> Serve["Chosen replica"]
    subgraph Server["Inside each replica"]
        Base["Base index version v"]
        Over["Trend overlay"]
        Blk["Blocklist"]
        Base --> Merge["Merge and rank"]
        Over --> Merge
        Merge --> Filter["Filter and take top K"]
        Blk --> Filter
    end
    Serve --> Base
    Serve --> Over
    Filter -->|response| E
    E -->|suggestions| C
    Q["Search frontends"] --> Log["Query log stream"]
    Log --> Bot["Bot and abuse filter"]
    Bot --> Raw[("Raw logs")]
    Bot --> TS["Trend stream job"]
    Raw --> Batch["Daily aggregation and build"]
    Batch --> Gate["Validation"]
    Gate --> Store[("Snapshot store")]
    Store --> Base
    TS --> Over
    TnS["Removal tool"] --> Blk
    TnS -->|purge| E
```

Keep the architecture focused on the agreed scope. Personalization, fuzzy matching, multi-language tokenization and LLM suggestions do not change the serving invariants; see [Parking Lot](PARKING-LOT.md).

## 11. Trade-offs

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Query-time work | Precomputed top-K per prefix | Subtree search | Bounded latency for short prefixes |
| Update model | Immutable daily snapshot + streaming overlay | Mutable live trie | Simple correctness, rollback, cheap reads |
| Distribution | Replicate whole locale, shard by locale | Shard by prefix | Hot short prefixes; index fits in memory |
| Caching | Edge 40 s + purge | No edge cache | Removes most load; TTL matches removal budget |
| Failure | Empty fast | Error or wait | Suggestions are an enhancement |
| Privacy | Aggregate, threshold, de-identify | Raw per-user logs in index | Suggestions are public output from private input |

## 12. Verification signals

- Server P50/P99 latency, edge hit rate, empty-response rate.
- Version skew across fleet; time from pointer flip to 100% adoption.
- Trend latency: first event to first suggestion.
- Removal prober hits (must be zero after 60 s).
- Build validation failures and rollback count.
