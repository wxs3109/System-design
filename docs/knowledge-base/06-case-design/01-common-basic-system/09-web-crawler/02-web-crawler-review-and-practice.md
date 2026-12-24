# Web Crawler: review and practice

Read the [Progressive design](01-web-crawler-the-main-line-of-progressive-design.md) first, then practice closed-book.

## 1. A 45-minute interview walkthrough

| Minute | What to do | What to say |
|---|---|---|
| 0–5 | Clarify | General web for search; HTML; output raw pages + events; obey `robots.txt`; freshness targets; no JS rendering in core |
| 5–10 | Estimate | 100 k pages/s, 20 Gbit/s, 125 TB/day compressed, 20 B URLs, 5 M discovered links/s, ≤ 1 page per host every 2–11 s → 200 k–1.1 M hosts in rotation |
| 10–15 | Minimal BFS and its failures | Politeness, memory, durability, priority |
| 15–25 | Frontier | Front priority queues, per-host back queues, ready-time heap, `robots.txt` caching and failure defaults |
| 25–32 | Distribution | Partition by host with consistent hashing; persistent backlog; URL store as source of truth; leases |
| 32–38 | Dedup and traps | Canonicalization, Bloom filter, SimHash, budgets, deadlines, SSRF |
| 38–42 | Recrawl | Change-rate estimate, importance, conditional GET |
| 42–45 | Wrap up | Trade-offs, metrics, extensions (rendering, multi-DC) |

## 2. Follow-ups with model answers

**How do you avoid overloading a site?** One host → one shard → one back queue; heap of next-allowed times; concurrency 1; delay adapts to response time and `Retry-After`; per-IP secondary limit.

**Why partition by host and not URL?** Politeness becomes a local decision with no distributed limiter on the hot path. Skew shows up as backlog on a shard, and fetch rate per host is capped anyway.

**What if a shard dies?** Its hosts move to other shards by consistent hashing; frontier is rebuilt from the URL store; leased URLs return after expiry; host delays restart conservatively.

**How do you detect duplicate content?** Exact hash for identical bodies; SimHash with small Hamming distance for near-duplicates; store content once.

**How do you handle a crawler trap?** URL length, depth, repeated segments, per-host and per-pattern budgets; deprioritize hosts with exploding URL counts.

**How do you decide when to recrawl?** Estimate change rate from history, weight by importance, clamp intervals, use conditional GET and sitemaps.

**Bloom filter false positives?** New URLs wrongly marked seen are skipped until the filter is rebuilt; at 1% this is acceptable for low-priority sources; confirm against the store for important ones.

**How do you handle JavaScript-heavy sites?** Separate rendering tier for a small, high-value subset with its own budget; much more CPU per page (see the [Parking Lot](PARKING-LOT.md)).

## 3. Common mistakes

- One global priority queue and "rate limiting" added later.
- Seen-set in one Redis set of 20 B entries without considering memory.
- Forgetting DNS as a bottleneck and a failure source.
- Treating `robots.txt` fetch failure as allow-all.
- No byte or time limits; no SSRF filter.
- Fixed recrawl intervals for everything.
- Claiming exactly-once fetches; at-least-once with leases is the honest contract.

## 4. Variations

| Variation | What changes |
|---|---|
| Single-site or price monitor | Politeness is the main constraint; no distribution needed; change detection per item |
| News crawler | Freshness in minutes; feeds and sitemaps dominate discovery; small corpus |
| Archive crawler | Keep every version (WARC files); storage dominates; dedup of unchanged content saves most |
| Focused / topical crawler | Classifier scores pages to prioritize outlinks |
| Crawling for ML data | Licensing and opt-out signals become core; content filtering |

## 5. Self-check

1. Compute bandwidth and fetcher count from 100 k pages/s.
2. Why does discovery dominate writes, and what does that change?
3. Draw the two-layer frontier and explain each layer's job.
4. What happens when `robots.txt` returns 503?
5. Which loss of discovered links do you accept, and which one must durable acceptance prevent? Why does neither fix itself on the next crawl?
6. How does a lease turn "lost" into "duplicate"?
7. Name four trap defenses.
8. Write the recrawl interval rule.
