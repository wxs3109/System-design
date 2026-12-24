# Web Crawler: progressive design

Each step: pressure or failure → why the current solution fails → minimum new mechanism → guarantee → cost and boundary. Numbers come from the [README](README.md#3-non-functional-assumptions).

## 1. Requirements and the contract

Clarify:

1. **Purpose.** General web for a search index? Then breadth, freshness and politeness all matter. A single-site scraper is a different, much smaller problem.
2. **Content types.** HTML only in the core; PDFs and images may be stored but not parsed.
3. **Output.** Raw page + metadata in storage, and an event for downstream indexers when a URL's content or status is new or changed. An unchanged recrawl sends no event. The crawler does not index.
4. **Freshness and coverage targets.** Important pages hourly, others daily to weekly.
5. **Rules.** Obey `robots.txt`, identify ourselves, honor per-host limits.

Internal contract between components:

```text
SubmitUrls([url, source, hint_priority])        // idempotent, from seeds and parsers
NextBatch(shard) → [lease_id, url, host]        // fetchers pull work
Complete(lease_id, result | error)              // records outcome, schedules next fetch
PageFetched event: {url, fetch_time, status, content_ref, fingerprint, outlinks_count}
```

Consumers read `PageFetched` from a stream and the content from object storage. Delivery to them is at-least-once; they deduplicate by `(url, fetch_time)`.

## 2. Estimates that change decisions

| Quantity | Estimate | Decision |
|---|---|---|
| Fetch rate | 100 k pages/s peak | Thousands of concurrent connections per machine; asynchronous I/O |
| Bandwidth | 100 k × 25 KB compressed ≈ 2.5 GB/s ≈ 20 Gbit/s | Spread over many machines and possibly data centers; bandwidth is a budget |
| In-flight fetches | Average fetch latency ~1 s (DNS + TLS + transfer, slow tail) → 100 k in flight | With ~1,000 concurrent fetches per fetcher process, ~100+ fetchers, plus headroom → a few hundred |
| Raw storage | 5 B/day × 25 KB ≈ 125 TB/day compressed | Object storage with lifecycle; keep only the latest N versions; content dedup saves a lot |
| URL store | 20 B URLs × ~200 B metadata ≈ 4 TB (before replication) | Sharded key-value store; not one machine |
| Seen-set | 20 B URLs; a Bloom filter at 1% false positive needs ~9.6 bits/URL ≈ 24 GB | Fits across a handful of nodes or per-shard in memory; false positives drop new URLs, so keep the rate low |
| Outlinks | ~50 links per page → 5 M discovered links/s at peak | Discovery is 50× fetch rate: dedup before writing, batch writes, and route to owner shard |
| DNS | Without caching, 100 k lookups/s against public resolvers | Local caching resolvers; per-host IP cached with TTL |
| Hosts | 200 M hosts, 1 fetch at a time per host and ≥ 1 s gap | Each host yields at most 1 page per (fetch time + delay): ≥ 2 s at the 1 s floor, ~11 s with the adaptive delay in the [politeness policy](01-web-crawler-the-main-line-of-progressive-design.md#4-pressure-politeness) (k ≈ 10 × 1 s response) → roughly 200 k–1.1 M hosts must be in rotation at any moment; scheduling breadth across hosts is mandatory |

Two conclusions shape everything: **discovered links outnumber fetches 50:1**, so deduplication is on the hot path; and **politeness caps each host at 1 page/s before accounting for fetch time**, so throughput comes from parallelism across hosts, not depth within a host.

For a fixed deadline, divide pages by available seconds first. A one-off crawl of 10 B pages in five days requires about 23 k successful fetches/s. At 2 MB transferred per page, that is about 46 GB/s (370 Gbit/s), or at least 370 hosts at 1 Gbit/s usable each before retries. Keeping all raw pages takes 20 PB; extracted text alone is much smaller. Even 8-byte URL fingerprints take 80 GB before indexing. Check that enough independent sites are ready: extra machines cannot override per-site delays.

## 3. Minimal design: one process, BFS

```text
queue = seeds; seen = set(seeds)
while queue:
    url = queue.pop_front()
    page = http_get(url)
    store(page)
    for link in extract_links(page):
        if link not in seen:
            seen.add(link)
            queue.push_back(link)
```

It works for a few thousand pages. It fails immediately on:

- **Politeness:** BFS from one site's page enqueues hundreds of links to the same host, which are then fetched back to back. This can overwhelm a small site.
- **Memory:** `seen` and `queue` grow to billions.
- **Durability:** a crash loses the queue.
- **Priority:** all URLs are equal; we spend effort on calendar pages instead of home pages.

## 4. Pressure: politeness

### Mechanism: a two-layer frontier

Separate **what is important** from **when a host may be contacted**.

```mermaid
flowchart TB
    In["Due URLs"] --> P["Front queues by priority"]
    P --> Sel["Biased selector"]
    Sel --> H["Back queues: one per host"]
    H --> Heap["Host ready times"]
    Heap --> W["Fetch worker"]
    W -->|reschedule| Heap
```

- **Front queues** hold URLs by priority (for example 3–10 levels). A selector pulls more often from higher levels.
- **Back queues** hold URLs per host; each host has exactly one queue on exactly one machine.
- A **min-heap** puts the host with the earliest next-allowed time first. Remove that host while a fetch is in flight. On completion, reinsert it at `now + max(1 s, crawl_delay, k × last_response_time)`; slow responses automatically slow us down for that host.
- Per-host concurrency is 1 by default; a raised limit is an explicit policy.

This structure is the classic design from Mercator-style crawlers; see [Frontier internals](optional/optional-frontier-and-politeness-scheduling.md).

### `robots.txt`

- Fetch `robots.txt` for each origin (scheme, host and port) before the first page. Cache the rules for at most 24 h here. Honor a supported `Crawl-delay` as an additional site preference; it is an extension, not a directive defined by RFC 9309.
- A missing `robots.txt` (404) permits crawling under our normal limits. On 429, 5xx or network failure, pause that origin and retry later. Do not interpret throttling as permission.
- Rules apply to the path at fetch time, not at discovery time, because rules can change between them.
- A policy update (operator block list, site complaint) is published as a versioned snapshot to fetchers and applies within 10 minutes.

### Guarantee and cost

The per-host rate cannot exceed policy regardless of how many URLs a host has. Cost: a host with 10 M URLs needs 10 M seconds ≈ 116 days at 1 req/s even before fetch time. A sitemap helps prioritize pages but does not grant a higher rate.

## 5. Pressure: scale beyond one machine

### Partition by host

Hash the host (or registered domain, so `a.example.com` and `b.example.com` share politeness when they share servers) onto frontier shards with consistent hashing. Consequences:

- Politeness becomes a local decision: one shard owns all URLs of a host, so its heap is authoritative.
- Discovered links are routed to their owner shard; parsers batch links by shard.
- `robots.txt` and DNS caches for a host live with its shard.

Alternative: partition by URL hash. That spreads load evenly but requires a distributed per-host rate limiter on every fetch, a remote call at 100 k/s with coordination. Host partitioning trades even load for local politeness; hot hosts are handled by their own rate limit anyway (they cannot go faster than policy), so the skew is in queue size, not fetch rate.

Hosts sharing one IP (shared hosting) also need a per-IP limit; keep a secondary per-IP bucket in the shard and accept that two shards may share an IP (soft limit, rare).

See [shard key and routing](../../../02-core-concepts/08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md).

### Persistent frontier

Billions of URLs do not fit in RAM. Each shard keeps:

- In memory: the heap of hosts and the heads of active host queues (a few hundred URLs per active host).
- On disk / in the URL store: the full per-host backlog, loaded in batches when the head runs low.

The URL store (sharded key-value, keyed by canonical URL, co-located by host) holds `next_fetch_time`. A **recrawl scheduler** scans for due URLs per shard and feeds front queues.

### Slow parsing ties up fetchers

When HTML parsing takes longer than fetching, let fetchers save the raw response and pass a content reference through a [durable work queue](../../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md). Parsers scale independently, extract text and links, and submit links back to the frontier. A failed parse can reread the object without contacting the site again. Keep the object until parsing completes or the retry budget expires.

## 6. Pressure: failures lose work

### Fetcher crash

Fetchers pull batches with a **lease** (for example 5 minutes). On `Complete`, the shard records the result and schedules the next fetch time. If the lease expires, the URL returns to its host queue. A slow fetch that finishes after lease expiry gets its completion rejected (lease ID mismatch); worst case is a duplicate fetch, never a lost URL. For a successful fetch, commit the content reference and a [pending parse event](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md) together; a relay can retry publication after a crash.

### Shard crash

Frontier state is reconstructible from the URL store (`next_fetch_time` is durable); the in-memory heap is a cache. In-flight leases are lost and replayed after restart. Checkpoint host state (next allowed time, backoff) periodically so a restart does not immediately hammer hosts; on cold start, apply a conservative default delay.

Acceptance means a durable URL-store write. A parser acknowledges work only after its link batches are accepted. On a crash, replay the parse and use idempotent URL inserts; otherwise a page that changes before recrawl can lose its outgoing links permanently.

### Host and network failures

- DNS: cache positive and negative answers locally with expiry. Pre-resolve hosts near the front of the ready heap to hide lookup latency without issuing lookups for the entire backlog. A DNS timeout delays that host, not the fetcher pool.
- Timeouts: connect 5 s, total deadline 30 s, byte cap 10 MB, decompressed cap too (decompression bombs).
- Per-host error backoff: after consecutive 5xx or timeouts, increase the host delay exponentially; after N days of failure, deprioritize the host.
- On 429 or 503, push only that host’s next-allowed time back, respecting both the local backoff and any longer `Retry-After`. Other ready hosts continue at their normal rate.

See [timeouts and overload](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/01-failure-model-timeout-and-overload-protection.md).

## 7. Pressure: duplicates

### URL duplicates

5 M discovered links/s, most already known. Steps:

1. **Canonicalize:** resolve relative paths, lowercase the scheme and host, and remove the default port and fragment. Drop known tracking and session parameters only when they do not affect the content. Preserve query order unless a site-specific rule proves it irrelevant. Treat canonical links as hints, not permission to merge arbitrary URLs.
2. **Batch and route** canonical URLs to the owner shard by host. Compute a URL fingerprint for the seen-set, separate from the body fingerprint below.
3. **Seen check:** a per-shard Bloom filter is a compact membership test. A negative means absent from the filter; insert conditionally into the URL store. A positive may be false: skipping all positives loses about 1% of new URLs at the assumed rate. Finding such a URL again does not help: it stays skipped until the filter is rebuilt. Confirm positives against the canonical URL for important sources, at the cost of extra lookups.

### Content duplicates

Mirrors, `www` vs non-`www`, print versions: the same content at many URLs.

- **Exact:** hash of normalized body (for example SHA-256). Store content once; map URLs to the content hash.
- **Near-duplicate:** SimHash (64-bit) over shingles; pages within a small Hamming distance (for example ≤ 3) are near-duplicates. Lookups use bit-block permutation tables.

Duplicate content lowers the priority of its URLs and suppresses `PageFetched` events for unchanged content, which helps meet the 1% target. Measure the stored duplicate rate rather than assuming the target is met. Details in [Deduplication, traps and recrawl](optional/optional-dedup-traps-and-recrawl.md).

## 8. Pressure: traps and abuse

- **Infinite spaces:** calendars (`?month=2099-12`), session IDs in paths, repeated path segments. Defenses: max URL length, max path depth, repeated-segment detection, per-host URL budget per crawl cycle, per-pattern budgets (normalize digits and count URLs per template).
- **Link farms and spam hosts:** host-level quality score limits priority.
- **Malicious responses:** byte caps, decompression caps, parser sandbox and timeouts.
- **SSRF:** resolve DNS ourselves and refuse private, loopback, link-local and metadata-service addresses, including after redirects.

The [per-host and per-pattern budget](README.md#6-core-invariants) means a trap wastes at most its budget, not the frontier.

## 9. Pressure: fixed budget vs a changing web

With 5 B fetches/day, revisiting 50 M important URLs hourly uses 1.2 B fetches/day. Revisiting the other 19.95 B weekly takes about 2.85 B/day, leaving about 0.95 B for discovery, retries and faster refreshes. These are targets, not permission to exceed host limits. Decide `next_fetch_time` per URL:

- **Importance:** link-based authority, traffic or downstream signals; home pages and hubs high.
- **Change rate:** estimate from history. If content changed in $c$ of the last $n$ fetches at interval $\Delta$, the change rate is roughly $\lambda \approx c / (n\Delta)$; set the interval near $1/\lambda$, clamped to [1 h, 30 days].
- **Conditional requests:** `If-Modified-Since` / `If-None-Match` → `304` costs little bandwidth.
- **Sitemaps and feeds** (`lastmod`) as hints, not truth.

The scheduler places due URLs into front queues by priority; politeness still governs timing. If due work exceeds capacity, low-priority URLs slip; that is the intended degradation.

## 10. Final architecture

```mermaid
flowchart TB
    subgraph Shard["Frontier shard, owns a set of hosts"]
        Sch["Recrawl scheduler"] --> FQ["Front priority queues"]
        FQ --> BQ["Per-host back queues"]
        BQ --> Heap["Host ready heap"]
        Robots[("Robots policy cache")] --> Gate["Check current path policy"]
        Heap --> Gate
        BF["Seen Bloom filter"]
    end
    US[("URL store, sharded by host")] --> Sch
    Gate -->|allowed| Fet["Fetchers with leases"]
    Gate -->|defer or skip| US
    Fet --> DNS["Caching DNS + SSRF filter"]
    DNS -->|approved destination| Web[("Web")]
    Fet --> OS[("Object storage: raw pages")]
    US -->|outbox relay| PQ["Parse queue: content references"]
    PQ --> Par["Parser sandbox"]
    OS --> Par
    Par --> Dedup["Content fingerprint store"]
    Par -->|links batched by shard| BF
    BF --> US
    Fet -->|commit content reference| US
    Dedup --> Stream["PageFetched stream"]
```

Keep the architecture focused on the agreed scope. JavaScript rendering, multi-data-center placement, and index building do not change these invariants; see the [Parking Lot](PARKING-LOT.md).

## 11. Trade-offs

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Partition key | Host / registered domain | URL hash | Local, exact politeness; skew is in backlog, not fetch rate |
| Frontier | Two layers: priority front, per-host back | Single priority queue | Priority and politeness are different constraints |
| Seen-set | Bloom filter + store | Store lookup for every link | 5 M links/s; accept small false-positive loss, which lasts until the filter is rebuilt |
| Discovery writes | Batched; durable before the parser acknowledges its work | One synchronous write per link; acknowledging before the write | Batches keep 5 M links/s affordable. A link lost in a crash may never return, because the page can change before the next crawl |
| `robots.txt` unreachable | Do not crawl | Crawl anyway | Politeness invariant |
| Recrawl | Adaptive by change rate and importance | Fixed interval | Fixed budget must go where change happens |

## 12. Verification signals

- Max observed requests/s and concurrency per host vs policy (must never exceed).
- Frontier lag: due-but-not-fetched URLs by priority.
- Lease expiry rate; URL store vs frontier reconciliation counts.
- Duplicate-content rate; `304` share; change detection precision.
- Per-host error and backoff distribution; top hosts by URL budget consumption (trap detection).
