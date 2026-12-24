# URL Shortener: progressive design

Scope: one Region of record, global readers. Numbers come from the [README](README.md#3-non-functional-assumptions): peak 1,000,000 redirects/s, 10,000 creates/s, roughly 150 billion links over 5 years, end-to-end redirect P99 < 100 ms, disable effective within 60 s.

## 1. Requirements and the external contract

Two operations carry the whole system:

```text
POST /links            {longUrl, alias?, expiresAt?}  Idempotency-Key: <uuid>
  → 201 {code, shortUrl}       | 409 alias taken | 422 unsafe URL | 429 rate limited

GET /{code}
  → 302 Location: <longUrl>    | 404 unknown / expired / deleted | 410 disabled (optional)
```

Plus owner / admin operations: `DELETE /links/{code}` and `POST /links/{code}:disable`.

What success and failure mean:

- `201`: the mapping is durable on the Link Store. Within 24 hours, retrying with the same caller, payload and Idempotency-Key returns the same code, never a second one.
- Create timeout: the client does not know whether the link exists; it retries with the same key. The server must make that safe.
- Redirect `302`: the target was valid at a moment no more than 5 minutes ago (60 s for disables).
- Redirect `404`: the code is unknown, or disabled / expired. A redirect never returns another link's target.

The mapping is **immutable**: a code never changes target. This one decision makes caching nearly free, and it is the reason "edit target" stays in the [Parking Lot](PARKING-LOT.md#1-mutable-links).

## 2. Back-of-the-envelope estimates that change decisions

| Quantity | Calculation | What it decides |
|---|---|---|
| Read:write | 1 M / 10 k = 100:1 | Optimize the read path; writes can afford a durable synchronous insert |
| Origin redirects | 1 M/s × (1 − 0.9 edge hit) = 100 k/s | Even with a CDN, the origin needs a cache tier, not only a database |
| Records | 1 k/s avg × 86,400 × 365 × 5 ≈ 158 billion (use 150 billion for sizing) | Too large for one database node; shard from day one of the "at scale" design |
| Storage | 150 billion records × 500 bytes per record ≈ 75 TB; × 3 copies ≈ 225 TB | Sharded key-value / wide-column store, not one relational instance |
| Hot set | If 20 % of daily active links take 80 % of clicks, and ~100 M links are active per day → hot 20 M × 500 bytes ≈ 10 GB | The hot set fits in memory of a small cache cluster |
| Code space | $62^7 \approx 3.5 \times 10^{12}$ vs $1.5 \times 10^{11}$ needed | 7 characters suffice with ~23× headroom; 6 characters ($5.7 \times 10^{10}$) do not |
| Create bandwidth | 10 k/s × 500 bytes = 5 MB/s | Writes are not a bandwidth problem; ID allocation and uniqueness are the issue |

Two numbers are traps: the 100 k/s origin load is per Region of record only if all edges forward to it, and the hot-set estimate assumes Zipf popularity; a single viral link can still concentrate 100 k/s onto one key ([section 6](01-url-shortener-the-main-line-of-progressive-design.md#6-pressure-2--read-scale-and-hot-keys)).

## 3. Data model

```text
links (
  code        string  primary key   -- 7-char Base62 or custom alias
  long_url    string                -- ≤ 2 KB, normalized
  owner_id    string  nullable      -- null for anonymous
  created_at  timestamp
  expires_at  timestamp nullable
  status      enum(ACTIVE, DISABLED, DELETED)
  status_ver  int
)
idempotency (caller_id, idem_key) → code, ttl 24 h
```

The only hot access pattern is "get by code". Secondary needs — "list my links" — use a secondary index on `owner_id`, read rarely. Do not add "find existing code for this long URL" as a global unique index unless the product requires deduplication; it doubles write cost and leaks whether someone else shortened the URL. See [Primary key, unique key and reference](../../../03-data-and-storage/02-data-model-primary-key-and-schema/02-primary-key-unique-key-and-reference.md).

## 4. Minimal design

One stateless app service + one relational table.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as App Service
    participant D as DB
    C->>S: POST /links (Idempotency-Key)
    S->>D: INSERT code, url (unique on code)
    D-->>S: ok
    S-->>C: 201 code
    C->>S: GET /{code}
    S->>D: SELECT url WHERE code=?
    S-->>C: 302 Location
```

This is correct at ~100 redirects/s. The first real question is not scale; it is **where the code comes from**.

## 5. Pressure 1 — generating unique short codes

Invariant protected: one code, one target, forever.

| Option | How it works | Failure / cost |
|---|---|---|
| Hash and truncate | Map a digest into the seven-character Base62 space | Different URLs can collide; retry with a new candidate and enforce uniqueness. Sharing codes across owners would also break independent deletion and analytics. |
| Random with conditional insert | Draw seven Base62 characters uniformly and retry on conflict | At 150 billion occupied codes, roughly 4% of draws collide. Random codes do not establish access rights. |
| Global counter + Base62 | Single sequence → encode | Single point of write contention; codes are sequential and enumerable |
| Counter ranges | An allocator hands each app instance a block of 100,000 IDs; instance encodes locally; optionally permute the integer before encoding | Allocator is off the hot path (one call per 100,000 creates); a crashed instance wastes its unused block — harmless; needs a bijective scramble to avoid enumeration |

**Decision:** counter ranges with a keyed permutation of the integer before Base62 encoding (or random-with-conditional-insert if you prefer zero coordination). Both are defensible in an interview; what is not defensible is hash-and-truncate without a collision story. Generated codes and aliases compete for the same `code` primary key. Use a conditional insert for both. If another request owns the code, return `409` for an alias or allocate a different candidate for a generated code.

The allocator stores `next_block` in a strongly consistent store (a single row updated with compare-and-set, or a coordination service). Since blocks are leased, not reclaimed, a crash can never cause two instances to hold the same ID. Details and the enumeration math are in [Short-code generation](optional/optional-short-code-generation.md); general background in [Distributed unique ID](../../../02-core-concepts/10-time-ordering-and-unique-id/03-distributed-unique-id.md).

Idempotent create: look up `(caller_id, Idempotency-Key)` and return the stored code only for a completed create. The idempotency row is keyed by `(caller_id, key)` and the link by `code`, so they usually live on different shards and cannot share a single-shard transaction. Instead: conditionally insert the idempotency row first with the code it reserves (`INSERT IF NOT EXISTS`); the winner then inserts the link; a retry resumes the reserved insert. Store the request identity on the link to distinguish a replay from a collision. On collision, change a generated reservation with compare-and-set so concurrent retries converge on one candidate. Only after the link insert succeeds is `201` returned. Without this, a client timeout plus retry produces two codes for one intent — not a correctness disaster, but a visible duplicate that the contract promised not to create.

## 6. Pressure 2 — read scale and hot keys

At 1 M redirects/s, route cache misses from the CDN through a load balancer to stateless redirect instances. Scale these separately from creation and ID allocation; both use the same Link Store.

### Step 1: Cache-Aside in a distributed cache

```mermaid
sequenceDiagram
    participant R as Redirect Service
    participant K as Cache
    participant D as Link Store
    R->>K: GET code
    alt hit
        K-->>R: url, status, expires_at
    else miss
        R->>D: read by code
        D-->>R: row or not found
        R->>K: SET code (TTL 5 min) or NEGATIVE (TTL 60 s)
    end
    R-->>R: Check expiry, status and disable cutoff
```

- A cached target is immutable, but status changes. The five-minute body TTL cannot enforce the separate 60-second disable deadline. Check the [disable cutoff](01-url-shortener-the-main-line-of-progressive-design.md#8-pressure-4--disable-must-beat-every-cache) before redirecting.
- **Negative Cache** for unknown codes, short TTL (60 s). Without it, enumeration bots that guess random codes go straight to the database — the cache protects only keys that exist.
- **Request coalescing** (single-flight per key on each instance) so 10,000 concurrent misses for a just-shared link produce one database read.
- Check `expires_at` on every origin hit. Cap each positive TTL, including the CDN response, at the remaining lifetime: a link expiring in 8 s can be cached for at most 8 s, even with a 60 s edge policy. Do not serve stale redirects after expiry. Reclaim expired rows later without reusing codes.
- A successful create deletes any negative entry for its code (a custom alias or random code may have been probed before it existed); otherwise a brand-new link could answer 404 for up to 60 s.

See [Cache read path](../../../05-general-design-patterns/01-cache-read-path/README.md).

### Step 2: CDN / edge caching for the viral head

A single viral code at 100 k+/s lands on one cache shard. Options:

| Option | Gain | Cost |
|---|---|---|
| In-process LRU in each redirect instance (e.g., 10 s TTL) | Hot keys served from memory, cache shard is spared | Another staleness layer; must be inside the 60 s disable budget |
| CDN caches the 302 response for up to 60 s (`Cache-Control: s-maxage=60, max-age=0, must-revalidate`, or a CDN-specific TTL header) | Most clicks never reach the Region; latency for global users drops | Disable needs a purge API call; per-click stats at origin are lost for cached hits |
| Replicate hot keys across cache shards | Spreads load | More invalidation fan-out |

**Decision:** in-process LRU (10 s) + CDN with up to 60 s of shared freshness on 302 responses. This is a ceiling, not a fresh 60 s at each layer. Subtract any delay in learning about disables ([section 8](01-url-shortener-the-main-line-of-progressive-design.md#8-pressure-4--disable-must-beat-every-cache)) and respect link expiry.

### 301 vs 302

- `301 Moved Permanently` is heuristically cacheable, and browsers typically keep it for a long time unless headers limit it: the cheapest possible redirect, but you lose clicks for stats and **you can never make a disable reach that browser**.
- `302 Found` (or 307) with `max-age=0, must-revalidate` makes the browser check again. A shared cache can still answer under `s-maxage`.

**Decision:** 302 by default. 301 only for a product tier that explicitly gives up disable and per-click stats. This is the single most common interview follow-up.

## 7. Pressure 3 — 150 billion rows: sharding the Link Store

At roughly 75 TB before replication, one database node would exceed the storage and recovery budget in this design. Partition by `code`:

- Hash of code (or the code itself, since permuted IDs are already uniform) → even distribution, every lookup is single-shard.
- Range sharding on sequential IDs would create a hot write shard for every new block; avoid it or keep the permutation.
- Owner listing becomes a scatter-gather or a separate `owner → codes` index table partitioned by `owner_id`, updated in the same create flow (asynchronously is fine; listing is not on the critical path).

A wide-column / key-value store (for example Cassandra, DynamoDB or a sharded MySQL with Vitess) all fit; the trade-off is operational familiarity versus built-in conditional-write semantics — the store must support **insert-if-not-exists** for aliases and random codes. See [Shard key and routing strategy](../../../02-core-concepts/08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md).

A redirect needs only one shard. Creation also touches the idempotency reservation, so it relies on the [resumable reservation protocol](01-url-shortener-the-main-line-of-progressive-design.md#5-pressure-1--generating-unique-short-codes), not an atomic write across shards.

## 8. Pressure 4 — disable must beat every cache

Invariant: a disabled or malicious link stops redirecting within 60 s.

Layers that can serve a stale positive answer, and the bound for each:

| Layer | Bound | Mechanism |
|---|---|---|
| Browser | 0 (a 302 is cached only if the response grants freshness) | Use 302 with `max-age=0, must-revalidate` for browsers and a bounded `s-maxage` for the CDN; do not send `private`, which forbids the CDN from caching at all |
| CDN | 60 s | Remaining shared budget **plus** a purge call on disable (best effort, makes it usually seconds) |
| In-process LRU | 10 s | TTL |
| Distributed cache | 5 min TTL — too long | On disable: write DB first, then delete the cache key; a delayed second delete after ~2 s reduces the read-old-then-set race |
| Link Store replicas | replication lag | Disable write goes to the primary; redirect cache fills read from the primary or quorum after a miss |

Ordering of the disable write: **database first, then invalidate**. If invalidation is lost, the 5-minute TTL would still violate the 60 s budget, so the disable transaction also records an outbox event. Each redirect instance consumes these events and checks its deny list on every redirect. Keep each disabled code for at least one hour and until stale replicas, delayed fills and cached copies can no longer restore the old version. Share one 60 s budget: if the origin has applied all disables through 10 s ago, allow at most another 50 s of edge freshness. If the origin cannot establish a fresh enough cutoff, check the primary or fail closed. Purge and delete only make this faster. A redirect instance that starts up loads a deny-list snapshot before it joins the load balancer. Delete and force-delete publish to the same list. Full window analysis: [Disable and stale-cache window](optional/optional-disable-and-stale-cache-window.md).

## 9. Pressure 5 — click statistics without slowing redirects

Synchronous `UPDATE links SET clicks = clicks + 1` on every redirect turns the hottest read key into the hottest write key.

```mermaid
flowchart LR
    R[Redirect Service] -- fire-and-forget, buffered --> L[(Event Log, partitioned by code)]
    L --> A[Stream Aggregator: per code, per minute]
    A --> S[(Stats Store)]
    CDN[CDN access logs] --> L
```

- Redirect instances buffer click events and send in batches; if the log is unavailable, they drop events after a bounded buffer instead of blocking redirects. Loss is visible as a gap, not a latency spike.
- Count edge-served redirects from CDN access logs, which arrive minutes late. Exclude requests already counted by the origin: 90 edge hits plus 10 forwarded redirects mean 100 clicks, not 10 or 110.
- The aggregator is at-least-once; counts may be slightly high after a replay. For approximate public counters this is accepted; dedup by event ID if billing depends on clicks (then it is no longer this case).

See [Batch and streaming data pipeline](../../../05-general-design-patterns/07-batch-and-streaming-data-pipeline/README.md) and [Event streaming platforms](../../../04-Infrastructure-Components/07-event-streaming-platforms/README.md).

## 10. Pressure 6 — abuse and security

| Threat | Minimal mechanism |
|---|---|
| Anonymous mass creation (spam campaigns) | Per-IP and per-account [rate limiting](../../01-common-basic-system/04-rate-limiter/README.md) on create; stricter quotas for anonymous users |
| Malicious targets (phishing, malware) | Synchronous check against a URL reputation list on create (fail-closed for anonymous, fail-open-and-rescan for trusted accounts); asynchronous rescan; disable path from [section 8](01-url-shortener-the-main-line-of-progressive-design.md#8-pressure-4--disable-must-beat-every-cache) |
| Enumeration of private links | Non-sequential codes (permutation or random), Negative Cache, rate limit on 404 bursts per client |
| Open redirect into internal hosts | Allow only `http`/`https`, reject private IP ranges and our own domain (prevents redirect loops) |

The redirect path never calls the safety service synchronously: it only reads `status`.

## 11. Failures

| Failure | User-visible result | Recovery |
|---|---|---|
| Cache cluster down | Redirect latency rises; Link Store must absorb origin load | Load-shed reads beyond a budget; in-process LRU and CDN still absorb the head |
| One Link Store shard primary down | Creates for new codes on that shard fail briefly; redirects continue from replicas and caches | Failover; resume the original reservation after failover |
| ID allocator down | No new blocks; instances keep using remaining IDs (100,000 per instance ≈ minutes of headroom) | Restore allocator; alert at block-low watermark |
| Event log down | Click counts gap; redirects unaffected | Bounded buffer, then drop with a metric |
| Region down | Redirects served from CDN for cached codes only, and only for their remaining lifetime (at most 60 s); after that they fail too. Creates fail | [Parking Lot](PARKING-LOT.md#2-multi-region-reads-and-writes): read replicas in a second Region |

Recovery and failover background: [Replication, failover and disaster recovery](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md).

## 12. Final architecture and where to stop

The architecture in the [README map](README.md#5-target-architecture-map) is now fully derived. Stop when you can defend:

- Conditional allocation that resolves collisions and discourages enumeration.
- A read path that survives 1 M/s with ≤ 100 k/s at origin.
- A disable bound of 60 s with each layer's contribution.
- Stats that cannot hurt redirects.

Revisit [multi-region writes](PARKING-LOT.md#2-multi-region-reads-and-writes), [analytics](PARKING-LOT.md#3-analytics-product) or [mutable links](PARKING-LOT.md#1-mutable-links) only when their requirements change the design.
