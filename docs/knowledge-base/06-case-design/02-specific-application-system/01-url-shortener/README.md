# Design URL Shortener

This case trains how to start from a single database table that maps a short code to a long URL, and let ID generation, caching, sharding, CDN redirects, abuse control and asynchronous click statistics appear only when scale, latency, hot spots, failures or security force them. It is not a copy of any commercial link product.

The default learning path has three documents:

1. This article: scope, assumptions, core model, architecture map and completion conditions.
2. [Progressive Design Main Line](01-url-shortener-the-main-line-of-progressive-design.md): from one table to a single-Region, read-optimized redirect service with a bounded-staleness cache and a disable path.
3. [Review and Practice](02-url-shortener-review-and-practice.md): a 45-minute interview walkthrough, follow-up questions, common mistakes and self-check.

Stop when the exercises pass. Short-code generation strategies and the disable / stale-cache window are deepened in [`optional/`](optional/); multi-Region writes, a full analytics product and custom domains stay in the [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#2-functional-boundaries); [Service targets](#3-non-functional-assumptions) |
| Estimation | [Code space and origin load](01-url-shortener-the-main-line-of-progressive-design.md#2-back-of-the-envelope-estimates-that-change-decisions) |
| API and Data Model | [API](01-url-shortener-the-main-line-of-progressive-design.md#1-requirements-and-the-external-contract); [Data model](01-url-shortener-the-main-line-of-progressive-design.md#3-data-model) |
| High-Level Architecture | [Create and redirect paths](#5-target-architecture-map) |
| Deep Dive | [Code allocation](01-url-shortener-the-main-line-of-progressive-design.md#5-pressure-1--generating-unique-short-codes); [Edge caching and redirects](01-url-shortener-the-main-line-of-progressive-design.md#6-pressure-2--read-scale-and-hot-keys) |
| Trade-offs and Extensions | [Click statistics](01-url-shortener-the-main-line-of-progressive-design.md#9-pressure-5--click-statistics-without-slowing-redirects); [Variations](02-url-shortener-review-and-practice.md#4-variations) |

## 1. Case portrait

| Dimension | This case |
|---|---|
| Primary archetype | Read-heavy key → value lookup with an immutable mapping |
| Core invariants | A short code, once created, maps to exactly one target for its whole life; a disabled or force-deleted code stops redirecting within 60 s; a failed create never leaves a half-visible mapping |
| Quality-attribute priority | Redirect availability → redirect latency → abuse prevention → create latency |
| Traffic / data shape | ~100:1 read:write (1 M/s redirects vs 10 k/s creates at peak); tiny records (~500 B); Zipf-like popularity, a few links take a large share of clicks |
| Failure strategy | Redirect may serve a cached mapping up to 5 min old (except disables, 60 s); create fails explicitly and is retried with an idempotency key; click statistics may lag and may lose a small, bounded fraction |
| Security boundaries | Phishing / malware targets, open-redirect abuse, code enumeration, anonymous mass creation |
| Key patterns | Unique ID generation, Base62 encoding, Cache-Aside, Negative Cache, CDN edge caching, Rate Limiting, asynchronous event pipeline |

## 2. Functional boundaries

In scope:

- Create a short link for a long URL, optionally with a custom alias and an expiry time.
- Redirect `GET /{code}` to the target with HTTP 301 or 302.
- Owner disables or deletes a link; the platform force-disables malicious links.
- Basic click counts per link (total and per day), eventually consistent.

Out of scope:

- Changing the target of an existing code (a "mutable link" is a different product; see [Parking Lot](PARKING-LOT.md)).
- Full analytics (referrer funnels, geo dashboards, A/B routing), billing, team workspaces, RBAC.
- Custom branded domains and TLS certificate management.
- Multi-Region active-active writes.
- Building the URL reputation engine itself; the case only consumes its verdicts.

## 3. Non-functional assumptions

| Item | Assumption |
|---|---|
| Creates | Peak 10,000/s, average ~1,000/s → ~2.6 B new links per month |
| Redirects | Peak 1,000,000/s total, average ~100,000/s (~100:1 read:write) |
| Origin share | With a CDN edge hit rate of ~90 % on the hot set, the origin sees ≤ 100,000 redirects/s at peak |
| Retention | Default 5-year lifetime unless expired earlier → up to ~150 B records |
| Record size | ~500 B with URL, owner, timestamps and flags → ~75 TB primary data, ~225 TB with 3 replicas |
| Redirect latency | End-to-end P99 < 100 ms; origin service P99 < 20 ms |
| Availability | Redirect 99.99 % per month (~4.3 min); create 99.9 % |
| Freshness | Normal cached mappings may be stale up to 5 min; disable / malicious / force-delete stops all redirects within 60 s |
| Code length | 7 Base62 characters → 62^7 ≈ 3.5 × 10^12 codes, ~23 × the 5-year need |

The numbers drive reasoning; they are not a product SLA. The same numbers are used in every file of this case.

## 4. Core model

| Concept | Meaning |
|---|---|
| Code | 7-character Base62 key, or a custom alias (4–32 chars from a restricted alphabet) |
| Link | `code → target URL`, owner, created_at, expires_at, status (`ACTIVE`, `DISABLED`, `DELETED`) |
| Status version | Monotonic number bumped on every status change; used to reason about stale caches |
| Click event | `(code, timestamp, coarse client info)` emitted after the redirect, never on its critical path |

## 5. Target architecture map

```mermaid
flowchart LR
    User --> CDN[CDN / Edge cache]
    CDN -->|miss| LB[Load Balancer]
    LB --> Redirect[Redirect Service]
    Redirect --> Cache[(Distributed Cache)]
    Redirect --> DB[(Link Store, sharded by code)]
    Redirect -.click event.-> Log[(Event Log)]
    Log --> Agg[Click Aggregator] --> Stats[(Stats Store)]

    Creator --> API[Create API + Rate Limit]
    API --> IDGen[ID Range Allocator]
    API --> Safety[URL Safety Check]
    API --> DB
    Admin[Abuse / Owner disable] --> API
    API -.purge.-> CDN
    API -.invalidate.-> Cache
```

The picture is a learning map and must be re-derivable along this pressure chain:

```text
One table: code → URL
→ How to produce unique short codes without collisions
→ 1 M redirects/s at peak and a Zipf hot set
→ Cache-Aside + Negative Cache, then CDN edge caching
→ ~150 B rows and 75 TB
→ Shard by code
→ Disable must win over caches
→ Bounded TTLs + explicit purge, 301 vs 302
→ Click counting must not slow redirects
→ Asynchronous event log and aggregation
→ Anonymous abuse and malicious targets
→ Rate limiting, safety check, enumeration resistance
```

## 6. Core invariants

1. A code maps to at most one target for its whole life; codes are never reused, even after deletion.
2. A create returns success only after the mapping is durable; a retried create with the same idempotency key returns the same code.
3. Custom aliases are claimed by a conditional insert; two creators can never both own one alias.
4. Redirect never blocks on statistics, the safety service or the ID allocator.
5. Any cached mapping is at most 5 minutes old; a disable is visible everywhere within 60 seconds.
6. A disabled, deleted or expired code never redirects to its old target after its window closes.

## 7. Core topics and links

- Unique ID and short-code generation: [Distributed unique ID](../../../02-core-concepts/10-time-ordering-and-unique-id/03-distributed-unique-id.md).
- Read path and caching: [Cache read path](../../../05-general-design-patterns/01-cache-read-path/README.md), [Distributed cache](../../../04-Infrastructure-Components/04-distributed-cache/README.md), [CDN and edge delivery](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md).
- Sharding and hot keys: [Partition, sharding and hotspot](../../../02-core-concepts/08-partition-sharding-and-hotspot/README.md).
- Idempotent create: [Idempotent API and external side effect](../../../02-core-concepts/06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md).
- Statistics pipeline: [Batch and streaming data pipeline](../../../05-general-design-patterns/07-batch-and-streaming-data-pipeline/README.md).
- Abuse control: [Rate Limiter case](../../01-common-basic-system/04-rate-limiter/README.md).

## 8. Completion criteria

Without the documents, you can:

- Estimate QPS, storage and code length in three minutes and say which number changes a decision.
- Compare hash-and-truncate, random-with-retry and counter-range allocation, and pick one with its failure window.
- Explain why the redirect path is Cache-Aside with a Negative Cache, and when a CDN is worth it.
- Choose 301 or 302 and state what you give up.
- Make a disable take effect within 60 s despite CDN and cache layers.
- Keep click counting off the critical path and state its loss / duplication boundary.
- Name three abuse vectors and the minimal mechanism for each.

## 9. Directory

```text
README.md
01-url-shortener-the-main-line-of-progressive-design.md
02-url-shortener-review-and-practice.md
optional/
  optional-short-code-generation.md
  optional-disable-and-stale-cache-window.md
PARKING-LOT.md
REVIEW.md
```
