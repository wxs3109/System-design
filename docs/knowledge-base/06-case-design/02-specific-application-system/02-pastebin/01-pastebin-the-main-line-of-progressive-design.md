# Pastebin: progressive design

Numbers come from the [README](README.md#3-non-functional-assumptions): peak 1,000 creates/s, 10,000 origin reads/s, max 1 MB, mean 20 KB, ~60 TB/year of content, deletion visible within 5 min, private reads fail-closed.

## 1. Requirements and the external contract

```text
POST /pastes  {content, language?, visibility, expiresIn, burnAfterReading?, encrypted?}
              Idempotency-Key: <uuid>
  → 201 {id, url}  | 413 too large | 429 rate limited | 422 rejected

GET /pastes/{id}       → 200 rendered | 404 not found / expired / deleted / not allowed
GET /raw/{id}          → 200 text/plain
DELETE /pastes/{id}    → 204
```

- `201` means the content and its metadata are durable. A normal failover inside the metadata store's quorum loses no acknowledged write. RPO < 1 min applies only to disaster recovery from an asynchronous copy.
- For `PRIVATE` pastes, unauthorized readers get `404`, not `403`, so existence is not leaked.
- A read never returns content whose metadata is deleted, expired or not visible to the caller — at the time the metadata was checked, which may be up to 5 min ago for public cached content.

## 2. Estimates that change decisions

| Quantity | Calculation | What it decides |
|---|---|---|
| Content growth | 100/s avg × 86,400 × 365 × 20 KB ≈ 60 TB/year | Content cannot live in the transactional database's rows |
| Metadata growth | 3 billion pastes/year × 300 bytes per paste ≈ 1 TB/year | Metadata fits a sharded key-value or relational store comfortably |
| Read bandwidth | 10 k/s × 20 KB = 200 MB/s ≈ 1.6 Gbit/s at origin | Large but ordinary; a 1 MB viral paste at 5 k/s alone is 5 GB/s → needs a CDN |
| Write bandwidth | 1 k/s × 20 KB = 20 MB/s; worst case 1 k/s × 1 MB = 1 GB/s | The API tier must stream bodies, not buffer them in memory; size limit enforced early |
| Expiry churn | ~70 % of 8.6 M/day expire → ~6 M deletions/day ≈ 70/s | The sweeper is a steady background load, not a nightly batch |
| ID space | $62^8 \approx 2.2 \times 10^{14}$ vs 3 billion pastes/year | Unlisted pastes are guessed with probability $1.4 \times 10^{-5}$ per random guess after a year; rate-limit lookups and require authentication for sensitive content |

## 3. Data model

```text
paste_meta (
  id            string primary key   -- 8 Base62
  owner_id      string nullable
  visibility    enum(PUBLIC, UNLISTED, PRIVATE)
  status        enum(PENDING, ACTIVE, DELETED, TAKEN_DOWN)
  created_at, expires_at
  burn_after_reading bool
  content_key   string               -- object key, immutable
  size, sha256, language, encrypted bool
)
acl (paste_id, principal) -- only for PRIVATE shared with named users
```

Object storage key: `content/<id>/<random>`. Each new upload attempt gets a fresh suffix. Retries of the same attempt reuse its `content_key`. Keep the bucket private; knowing a key must not grant access.

## 4. Minimal design

One service, one relational table with a `TEXT` column. Correct at small scale; reads are one row lookup; delete is one `UPDATE`. It breaks on size: 60 TB/year of text in database rows makes backups, replication and vacuum dominated by bytes nobody queries, and every 1 MB read occupies database I/O meant for small lookups.

## 5. Pressure 1 — separate metadata from content

**Mechanism:** metadata in a database, content in object storage (for example Amazon S3, Azure Blob Storage, Google Cloud Storage). Object stores give high durability through replication or erasure coding, cheap capacity, and lifecycle rules; they are slower per request (tens of ms) and have no transactions with your database. See [Large object and object storage](../../../03-data-and-storage/06-large-object-and-object-storage/README.md).

Optional small-content inline: content under ~4 KB may be stored inline in the metadata row to save one round trip. It keeps two code paths; adopt it only if object-store latency dominates the read P99.

### The two-store problem

Invariant: a visible paste has durable content. Write ordering:

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Paste API
    participant O as Object Storage
    participant M as Metadata Store
    C->>A: POST /pastes
    A->>M: insert id, content_key, status=PENDING
    A->>O: PUT bytes at content_key
    O-->>A: ok
    A->>M: activate only if still PENDING with the same content_key
    M-->>A: activation committed
    A-->>C: 201 id
```

- Crash before the blob PUT: the `PENDING` row has no blob and is never visible. After one hour the cleaner can mark it `DELETED` if it is still `PENDING` with the same `content_key`.
- Crash after PUT, before `ACTIVE`: the same conditional update claims the orphan for cleanup. Delete the blob only if the cleaner wins. If activation wins, leave the blob alone.
- Readers only show `ACTIVE`.

The simpler order — PUT blob, then insert `ACTIVE` metadata — is also correct and costs one write less; its leftover is an orphan blob with no row, found only by listing the bucket. The `PENDING` row makes orphans discoverable by a metadata query. Details: [Write ordering and orphan cleanup](optional/optional-write-ordering-and-orphan-cleanup.md).

Idempotency: the `(caller_id, Idempotency-Key) → id` record is written with the `PENDING` row; a retry returns the same id and resumes or reports the earlier attempt.

### Large uploads

For up to 1 MB the API streams the body to object storage. Beyond that, a separate path issues a pre-signed upload URL so bytes go client → object store directly and the API only commits metadata. That path is mentioned, not designed, here.

## 6. Pressure 2 — reads and viral pastes

10 k reads/s at origin, each needing metadata + content.

- **Metadata cache** (Cache-Aside, TTL 5 min; Negative Cache 60 s). Metadata is tiny; the hot set fits easily.
- **Content cache** for small hot blobs (≤ 64 KB) in the same distributed cache; larger blobs stream from object storage. Since blobs are immutable, the content cache never needs invalidation — only authorization and deletion decide whether to *serve* it, and those come from metadata.
- **CDN** for `PUBLIC` pastes only: cap `max-age` in seconds at `min(300 − metadata age, expires_at − now)`. Omit the expiry term for a paste that never expires. Four-minute-old metadata leaves at most 60 seconds, not another five minutes. If the budget is exhausted, revalidate before serving and reject expired pastes. Coalesce simultaneous cache misses at each edge to limit origin load.
- `UNLISTED`: `Cache-Control: private, no-store` — do not cache the response. Recheck visibility on the next request. (A CDN with signed, short-lived URLs is possible; see the [Parking Lot](PARKING-LOT.md#4-unlisted-content-on-the-cdn).)
- `PRIVATE`: `Cache-Control: no-store`.

```mermaid
flowchart TD
    R[GET /pastes/id] --> M{metadata from cache or store}
    M -->|missing / not ACTIVE / expired| N[404]
    M -->|Ordinary private| Z{"Authorized?"}
    Z -->|check failed or error| E[503 or 404, never content]
    Z -->|no| N
    Z -->|yes| C[fetch content]
    M -->|Ordinary public or unlisted| C
    M -->|One-time| B{"Authorized and claim won?"}
    B -->|Yes| C
    B -->|No| N
    C --> O[200 with Cache-Control by visibility]
```

See [Cache read path](../../../05-general-design-patterns/01-cache-read-path/README.md) and [CDN and edge delivery](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md).

## 7. Pressure 3 — access control and enumeration

Invariant: private content is fail-closed.

- `PRIVATE` reads require an authenticated principal and an ACL check. If the identity provider or ACL store is unreachable, return `503` — never fall back to "public".
- The metadata cache may hold visibility for private pastes, but cached content for private pastes is only served after the check, in the same request.
- Anyone with an `UNLISTED` link can read it. Random IDs and rate limits reduce discovery but do not replace authorization. Use `PRIVATE` for sensitive pastes.
- Keep object storage private. Issue direct URLs only where the contract allows reuse until expiry. Cap their lifetime by the remaining deletion and expiry budget. Proxy private and one-time reads that require a fresh check.

## 8. Pressure 4 — expiry, deletion and take-down

Invariant: within 5 min, no read path returns the content.

| Layer | How the 5-min bound holds |
|---|---|
| Read service | Checks `status` and `expires_at` on every read — expiry is correct immediately, regardless of cleanup |
| Metadata cache | TTL 5 min, plus delete on owner delete / take-down |
| Content cache | Only served after a metadata check, so stale bytes are harmless |
| CDN | `max-age = min(300 − metadata age, expires_at − now)` for public, so a stale metadata cache entry and an edge copy cannot stack to ~10 min; purge on delete / take-down for speed |
| Browser | Public: remaining freshness budget only; unlisted and private: no storage |
| Pre-signed URLs | Expire within `min(300 − metadata age, expires_at − now)` seconds. Do not issue a URL if no time remains. |

Physical deletion is a separate, slower process: a sweeper scans `expires_at < now` (index on `expires_at`, ~70 deletions/s), marks rows `DELETED`, deletes blobs, then removes rows after a grace period. Object-storage lifecycle rules can act as a safety net, but cannot read our metadata, so they are not the main mechanism. See [Expiry, delete and burn after reading](optional/optional-expiry-delete-and-burn-after-reading.md).

### Burn after reading

After authorization, use an [atomic burn claim](optional/optional-expiry-delete-and-burn-after-reading.md#5-burn-after-reading) that checks status, expiry and the burn flag. Only the winner reads the blob. If delivery fails after the claim, the paste is lost. This is at-most-once delivery, not guaranteed delivery. Never cache a burn paste.

## 9. Pressure 5 — abuse

| Threat | Mechanism |
|---|---|
| Spam / malware hosting | Per-IP and per-account [rate limits](../../01-common-basic-system/04-rate-limiter/README.md); size limits; asynchronous moderation scan after create; take-down sets `TAKEN_DOWN` → 5-min path |
| Credential leaks pasted publicly | Asynchronous secret-pattern scan for public pastes; notify / auto-unlist (policy decision) |
| Enumeration of unlisted pastes | Random IDs, 404 rate limiting, Negative Cache |
| XSS via rendered pastes | Serve raw content from a separate sandbox domain with `Content-Type: text/plain` and `X-Content-Type-Options: nosniff`; render with escaping |

Moderation is asynchronous because a synchronous classifier would put an external dependency on the create path; anonymous creates can still get a lightweight synchronous check.

### Client-side encryption

With `encrypted=true`, the client encrypts before upload and puts the key in the URL fragment (`#key`), which browsers do not send to the server. The server stores ciphertext and cannot moderate the content; it still learns size, timing, IP and visibility. Lose the URL, lose the paste. That limit belongs in the contract, not in a footnote.

## 10. Failures

| Failure | Visible result | Recovery |
|---|---|---|
| Object storage slow / unavailable | Creates fail with 503; reads of uncached content fail; cached small pastes still served | Retry with backoff; the `PENDING` cleaner removes leftovers |
| Metadata store primary down | Creates fail; reads continue from cache and replicas; private reads that cannot authorize fail-closed | Failover to another quorum member; no acknowledged write is lost. Only disaster recovery from the asynchronous copy can lose up to 1 min of writes |
| Auth service down | Public and unlisted reads continue; private reads return 503 | Bulkhead the auth dependency so it cannot slow public reads |
| Sweeper stopped | Expired pastes still return 404 (read-time check); storage grows | Alert on sweeper lag |
| CDN purge fails | Public deleted content may be served until max-age (≤ 5 min) | The remaining freshness budget enforces the bound without a purge |

Background: [Bulkhead, circuit breaker and graceful degradation](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md).

## 11. Where to stop

Stop when the [README map](README.md#5-target-architecture-map) is derived and you can defend write ordering, visibility-aware caching, the 5-minute deletion bound and fail-closed private reads. Version history, search, collaborative editing, very large files and multi-Region are in the [Parking Lot](PARKING-LOT.md).
