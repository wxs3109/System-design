# Web Crawler: the main line of progressive design

Each step: pressure or failure → why the current solution fails → minimum new mechanism → guarantee → cost and boundary. Numbers come from the [README](README.md#3-non-functional-assumptions).

## 1. Requirements and the contract

Clarify:

1. **Purpose.** General web for a search index? Then breadth, freshness and politeness all matter. A single-site scraper is a different, much smaller problem.
2. **Content types.** HTML only in the core; PDFs and images may be stored but not parsed.
3. **Output.** Raw page + metadata in storage, and an event per fetched page for downstream indexers. The crawler does not index.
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
| Hosts | 200 M hosts, 1 fetch at a time per host and ≥ 1 s gap | Each host yields at most 1 page per (fetch time + delay): ≥ 2 s at the 1 s floor, ~11 s with the adaptive delay of section 4 (k ≈ 10 × 1 s response) → roughly 200 k–1 M hosts must be in rotation at any moment; scheduling breadth across hosts is mandatory |

Two conclusions shape everything: **discovered links outnumber fetches 50:1**, so deduplication is on the hot path; and **politeness caps each host at about 1 page/s**, so throughput comes from parallelism across hosts, not depth within a host.

## 3. Minimal design: one process, BFS

```text
queue = seeds; seen = set(seeds)
while queue:
    url = queue.pop()
    page = http_get(url)
    store(page)
    for link in extract_links(page):
        if link not in seen: seen.add(link); queue.push(link)
```

It works for a few thousand pages. It fails immediately on:

- **Politeness:** BFS from one site's page enqueues hundreds of links to the same host, which are then fetched back to back. We are a denial-of-service attack against small sites.
- **Memory:** `seen` and `queue` grow to billions.
- **Durability:** a crash loses the queue.
- **Priority:** all URLs are equal; we spend effort on calendar pages instead of home pages.

## 4. Pressure: politeness

### Mechanism: a two-layer frontier

Separate **what is important** from **when a host may be contacted**.

```mermaid
flowchart LR
    In[Due URLs] --> P[Front queues by priority]
    P --> Sel[Biased selector]
    Sel --> H[Back queues: one per host]
    H --> Heap[Min-heap of host next-allowed-time]
    Heap --> W[Fetch worker]
    W -->|done, set next time = now + delay| Heap
```

- **Front queues** hold URLs by priority (for example 3–10 levels). A selector pulls more often from higher levels.
- **Back queues** hold URLs per host; each host has exactly one queue on exactly one machine.
- A **heap ordered by next-allowed-time** decides which host is ready. After a fetch, the host's next time is `now + max(crawl_delay, k × last_response_time)`; slow responses automatically slow us down for that host.
- Per-host concurrency is 1 by default; a raised limit is an explicit policy.

This structure is the classic design from Mercator-style crawlers; see [Frontier internals](optional/optional-frontier-and-politeness-scheduling.md).

### `robots.txt`

- Fetch `robots.txt` per host before the first page; cache with expiry (≤ 24 h, as commonly honored; RFC 9309 says not to use a cached copy for more than 24 h unless unreachable).
- 4xx on `robots.txt` → treat as allow-all; 5xx or network failure → treat as disallow-all for that host and retry later. This "unreachable means do not crawl" default protects the politeness invariant.
- Rules apply to the path at fetch time, not at discovery time, because rules can change between them.
- A policy update (operator block list, site complaint) is published as a versioned snapshot to fetchers and applies within 10 minutes.

### Guarantee and cost

The per-host rate cannot exceed policy regardless of how many URLs a host has. Cost: a host with 10 M URLs needs 10 M seconds ≈ 116 days at 1 req/s. That is correct behaviour; big sites that want faster crawling provide sitemaps or agreements.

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

## 6. Pressure: failures lose work

### Fetcher crash

Fetchers pull batches with a **lease** (for example 5 minutes). On `Complete`, the shard records the result and schedules the next fetch time. If the lease expires, the URL returns to its host queue. A slow fetch that finishes after lease expiry gets its completion rejected (lease ID mismatch); worst case is a duplicate fetch, never a lost URL.

### Shard crash

Frontier state is reconstructible from the URL store (`next_fetch_time` is durable); the in-memory heap is a cache. In-flight leases are lost and replayed after restart. Checkpoint host state (next allowed time, backoff) periodically so a restart does not immediately hammer hosts; on cold start, apply a conservative default delay.

That satisfies "≥ 99.9% of accepted URLs are not silently lost": acceptance means written to the URL store; everything else is derived. Writes of discovered links are batched; a parser crash before its batch flushed loses links, but they are rediscovered at the page's next crawl. Declare that boundary rather than paying for synchronous writes of 5 M links/s.

### Host and network failures

- DNS: local caching resolvers; per-host negative caching; a DNS timeout is a host-level backoff, not a fetcher-level block.
- Timeouts: connect 5 s, total deadline 30 s, byte cap 10 MB, decompressed cap too (decompression bombs).
- Per-host error backoff: after consecutive 5xx or timeouts, increase the host delay exponentially; after N days of failure, deprioritize the host.
- 429 and 503 with `Retry-After`: honor them.

See [timeouts and overload](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/01-failure-model-timeout-and-overload-protection.md).

## 7. Pressure: duplicates

### URL duplicates

5 M discovered links/s, most already known. Steps:

1. **Canonicalize:** lowercase scheme/host, remove default port and fragment, resolve relative paths, sort query parameters, drop known session and tracking parameters, honor `rel=canonical` after fetch.
2. **Seen check:** per-shard Bloom filter in front of the URL store. "Definitely new" → insert; "maybe seen" → either trust it (lose ~1% of truly new URLs) or confirm in the URL store. At 5 M/s, confirming every hit is expensive; a common compromise is to confirm only for higher-priority sources.
3. **Batch and route** to the owner shard.

### Content duplicates

Mirrors, `www` vs non-`www`, print versions: the same content at many URLs.

- **Exact:** hash of normalized body (for example SHA-256). Store content once; map URLs to the content hash.
- **Near-duplicate:** SimHash (64-bit) over shingles; pages within a small Hamming distance (for example ≤ 3) are near-duplicates. Lookups use bit-block permutation tables.

Duplicate content lowers the priority of its URLs and suppresses `PageFetched` events for unchanged content, which keeps the duplicate rate below 1%. Details in [Deduplication, traps and recrawl](optional/optional-dedup-traps-and-recrawl.md).

## 8. Pressure: traps and abuse

- **Infinite spaces:** calendars (`?month=2099-12`), session IDs in paths, repeated path segments. Defenses: max URL length, max path depth, repeated-segment detection, per-host URL budget per crawl cycle, per-pattern budgets (normalize digits and count URLs per template).
- **Link farms and spam hosts:** host-level quality score limits priority.
- **Malicious responses:** byte caps, decompression caps, parser sandbox and timeouts.
- **SSRF:** resolve DNS ourselves and refuse private, loopback, link-local and metadata-service addresses, including after redirects.

Invariant 4 (bounded budget per host/pattern) means a trap wastes at most its budget, not the frontier.

## 9. Pressure: fixed budget vs a changing web

5 B fetches/day against 20 B URLs means we cannot refetch everything daily. Decide `next_fetch_time` per URL:

- **Importance:** link-based authority, traffic or downstream signals; home pages and hubs high.
- **Change rate:** estimate from history. If content changed in $c$ of the last $n$ fetches at interval $\Delta$, the change rate is roughly $\lambda \approx c / (n\Delta)$; set the interval near $1/\lambda$, clamped to [1 h, 30 days].
- **Conditional requests:** `If-Modified-Since` / `If-None-Match` → `304` costs little bandwidth.
- **Sitemaps and feeds** (`lastmod`) as hints, not truth.

The scheduler places due URLs into front queues by priority; politeness still governs timing. If due work exceeds capacity, low-priority URLs slip; that is the intended degradation.

## 10. Final architecture

```mermaid
flowchart TB
    subgraph Shard[Frontier shard, owns a set of hosts]
        Sch[Recrawl scheduler] --> FQ[Front priority queues]
        FQ --> BQ[Per-host back queues]
        BQ --> Heap[Host ready heap]
        Robots[(robots cache)]
        BF[Seen Bloom filter]
    end
    US[(URL store, sharded by host)] --> Sch
    Heap --> Fet[Fetchers with leases]
    Fet --> DNS[Caching DNS + SSRF filter]
    Fet --> Web[(Web)]
    Fet --> OS[(Object storage: raw pages)]
    Fet --> Par[Parser sandbox]
    Par --> Dedup[Content fingerprint store]
    Par -->|links batched by shard| BF
    BF --> US
    Fet -->|Complete| US
    Dedup --> Stream[PageFetched stream]
```

Stop here. JavaScript rendering, multi-data-center placement, and index building do not change these invariants; see the [Parking Lot](PARKING-LOT.md).

## 11. Trade-offs

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Partition key | Host / registered domain | URL hash | Local, exact politeness; skew is in backlog, not fetch rate |
| Frontier | Two layers: priority front, per-host back | Single priority queue | Priority and politeness are different constraints |
| Seen-set | Bloom filter + store | Store lookup for every link | 5 M links/s; accept small false-positive loss |
| Discovery writes | Batched, loss bounded to re-discovery | Synchronous durable per link | Cost vs a loss that heals on next crawl |
| `robots.txt` unreachable | Do not crawl | Crawl anyway | Politeness invariant |
| Recrawl | Adaptive by change rate and importance | Fixed interval | Fixed budget must go where change happens |

## 12. Verification signals

- Max observed requests/s and concurrency per host vs policy (must never exceed).
- Frontier lag: due-but-not-fetched URLs by priority.
- Lease expiry rate; URL store vs frontier reconciliation counts.
- Duplicate-content rate; `304` share; change detection precision.
- Per-host error and backoff distribution; top hosts by URL budget consumption (trap detection).
