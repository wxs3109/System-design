# Design a Web Crawler

This case trains how to grow a crawler from "a loop that fetches a URL and pushes its links onto a queue" into a distributed crawler whose frontier survives node loss, whose politeness cannot be bypassed by any single host, and whose recrawl policy spends a fixed fetch budget where content actually changes. It is a basic system: search indexing, archiving, price monitoring and ML data teams consume its output.

Default path:

1. This article: scope, assumptions, architecture map and completion conditions.
2. [Progressive Design Mainline](01-web-crawler-the-main-line-of-progressive-design.md).
3. [Review and Practice](02-web-crawler-review-and-practice.md).

Optional: [Frontier internals and politeness scheduling](optional/optional-frontier-and-politeness-scheduling.md), [Deduplication, traps and recrawl](optional/optional-dedup-traps-and-recrawl.md). Parked: [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#2-functional-scope); [Crawl budget](#3-non-functional-assumptions) |
| Estimation | [Fetch rate and bandwidth](01-web-crawler-the-main-line-of-progressive-design.md#2-estimates-that-change-decisions) |
| API and Data Model | [Worker protocol](01-web-crawler-the-main-line-of-progressive-design.md#1-requirements-and-the-contract); [URL and host state](#4-core-model) |
| High-Level Architecture | [Discovery and recrawl loop](#5-target-architecture-map) |
| Deep Dive | [Politeness](01-web-crawler-the-main-line-of-progressive-design.md#4-pressure-politeness); [Recovery](01-web-crawler-the-main-line-of-progressive-design.md#6-pressure-failures-lose-work); [Deduplication](01-web-crawler-the-main-line-of-progressive-design.md#7-pressure-duplicates) |
| Trade-offs and Extensions | [Partitioning and coverage](01-web-crawler-the-main-line-of-progressive-design.md#11-trade-offs) |

## 1. Case portrait

| Dimension | Agreement in this case |
|---|---|
| Primary archetype | Large-scale distributed work scheduling with a persistent, prioritized queue (the frontier) and external rate constraints |
| Core invariants | Scheduling state for each canonical URL is durable and recoverable; no fetch violates `robots.txt` or the per-host rate/concurrency limit; one host or trap cannot monopolize the frontier; each stored page is traceable to URL, fetch time and response metadata |
| Quality-attribute priority | Politeness and safety → durability of frontier → coverage of important pages → freshness → throughput → cost |
| Traffic / data shape | Write-heavy, I/O-bound; billions of URLs, extremely skewed host distribution; network bandwidth and DNS are real bottlenecks |
| Failure strategy | Leases on fetch work; crashed worker's URLs return after lease expiry; per-host backoff on errors; deadlines and size caps on every fetch; trap detection by depth and pattern budgets |
| Security boundaries | Fetched content is untrusted (malware, decompression bombs, malicious redirects to internal addresses); no access to private networks (SSRF); identifiable user agent and an abuse contact |
| Key patterns | Partitioning by host, priority + politeness queues, consistent hashing, Bloom filter / sketches, content fingerprinting, object storage for blobs, adaptive recrawl |

## 2. Functional scope

Core functions:

- Accept seed URLs and discovered URLs; canonicalize them.
- Schedule fetches by priority and recrawl policy while obeying `robots.txt` and per-host limits.
- Fetch over HTTP(S) with DNS resolution, redirects, timeouts and size limits.
- Store raw responses and metadata; extract text and links from HTML; publish "page fetched" events to downstream consumers.
- Detect duplicate URLs and near-duplicate content; recrawl pages based on change rate and importance.

Out of scope:

- Building the search index, ranking and query serving (see [Search and Autocomplete](../../02-specific-application-system/11-search-and-autocomplete/README.md)).
- Full JavaScript rendering for every page (a separate, expensive rendering tier is parked).
- Bypassing logins, paywalls, CAPTCHAs or anti-bot controls.
- Crawling the deep web behind forms.

## 3. Non-functional assumptions

| Item | Assumption |
|---|---|
| Fetch rate | 100,000 pages/s peak, ~60,000/s average → about 5 B fetches/day |
| Corpus | 20 B known URLs in the frontier/URL store; ~50 M high-priority pages targeted for hourly refresh |
| Page size | 100 KB average HTML uncompressed, ~25 KB compressed; cap 10 MB per response |
| Hosts | ~200 M hosts; heavy skew (a few million hosts hold most URLs) |
| Politeness | Default 1 request at a time per host and ≥1 s between requests, unless `robots.txt` `Crawl-delay` or a site agreement says otherwise; `robots.txt` cached ≤ 24 h, and policy updates apply within 10 minutes |
| Durability | ≥ 99.9% of accepted URLs are not silently lost to node failure; failures retried by policy |
| Freshness | Important pages hourly; ordinary daily to weekly; duplicate-content rate below 1% of stored pages |
| Isolation | DNS failures, slow hosts, oversized responses and traps are contained with deadlines |

## 4. Core model

| Concept | Meaning |
|---|---|
| Canonical URL | Normalized URL (scheme/host lowercase, default port removed, fragment removed, query parameters sorted, known tracking parameters dropped) |
| URL record | Canonical URL → host, status, last fetch, next fetch time, priority, content fingerprint, retry count |
| Host record | Host → next allowed fetch time, error/backoff state, IP; per origin (scheme, host, port) → `robots.txt` rules, expiry and optional crawl delay |
| Frontier | The set of URLs due for fetching, organized by priority and by host |
| Fetch result | Status code, headers, body location in object storage, fingerprint, outlinks |

## 5. Target architecture map

```mermaid
flowchart LR
    Seeds --> Ingest[URL ingest: canonicalize, dedup]
    Ingest --> US[(URL store)]
    US --> Sched[Recrawl scheduler]
    Sched --> F[Frontier shards by host]
    F --> Fetch[Fetchers]
    Fetch --> DNS[DNS cache]
    Fetch --> Robots[robots.txt cache]
    Fetch --> Web[(Web)]
    Fetch --> Blob[(Object storage)]
    Fetch --> PQ[Parse queue: content references]
    PQ --> Parse[Parser and extractor]
    Blob --> Parse
    Parse --> Ingest
    Parse --> CD[Content dedup]
    CD --> Out[Page-fetched events]
```

Pressure chain:

```text
Single-process BFS loop
→ hammering one host
→ per-host politeness queues
→ billions of URLs do not fit in memory or one machine
→ partition by host, persistent frontier
→ worker crashes lose in-flight URLs
→ leases and checkpointed frontier
→ duplicate URLs and duplicate content
→ canonicalization, seen-set, fingerprints
→ traps and slow hosts
→ budgets, deadlines, size caps
→ fixed budget vs changing web
→ priority and adaptive recrawl
```

## 6. Core invariants

1. Every canonical URL has exactly one owner shard, determined by its host.
2. A URL removed from the frontier for fetching is either completed, retried after lease expiry, or explicitly dropped with a reason; never silently lost.
3. No fetch starts before the host's next allowed time or beyond its concurrency limit, and no fetch proceeds without a valid or safely defaulted `robots.txt` decision.
4. Each host and each URL pattern has a bounded budget; no single host can exceed its share of fetcher capacity.
5. Every fetch has a deadline and a byte limit.
6. The crawler never fetches private, loopback or link-local addresses.

## 7. Core topics

- URL frontier: priority and politeness as two queue layers.
- Host-based partitioning and its hot-host consequences.
- `robots.txt` semantics and caching.
- URL canonicalization, seen-set, content fingerprints (exact and near-duplicate).
- Failure: leases, retries, DNS failures, traps.
- Storage: raw content in object storage, metadata in a key-value store.
- Recrawl scheduling under a fixed budget.

## 8. Completion standards

- Draw the architecture in five minutes and explain why the frontier has two layers.
- Estimate bandwidth, storage and the number of fetchers.
- Trace one URL from discovery to stored page and outlinks.
- Explain how a crashed fetcher, a dead DNS server and an infinite calendar page are each contained.
- Explain how recrawl priority is chosen.

## 9. Links

- [Sharding, shard keys and hot spots](../../../02-core-concepts/08-partition-sharding-and-hotspot/README.md)
- [Timeouts and overload protection](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/01-failure-model-timeout-and-overload-protection.md)
- [Leases](../../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md)
- [Object storage for large objects](../../../03-data-and-storage/06-large-object-and-object-storage/README.md)
- [Batch and streaming pipelines](../../../05-general-design-patterns/07-batch-and-streaming-data-pipeline/README.md)
- Related cases: [Object Storage](../05-object-storage/README.md), [Job Scheduler](../06-job-scheduler/README.md), [Rate Limiter](../04-rate-limiter/README.md)

## 10. Directory

```text
README.md
01-web-crawler-the-main-line-of-progressive-design.md
02-web-crawler-review-and-practice.md
optional/
  optional-frontier-and-politeness-scheduling.md
  optional-dedup-traps-and-recrawl.md
PARKING-LOT.md
REVIEW.md
```
