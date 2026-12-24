# Design Pastebin

This case trains how to start from a single table that stores text by ID, and let metadata/content separation, object storage, caching, access control, lifecycle cleanup and abuse handling appear only when size, durability, privacy or deletion pressure forces them. It reuses the ID and read-path reasoning of the [URL Shortener](../01-url-shortener/README.md) and focuses on what is different: **content is large, may be private, and must disappear on time**.

Default learning path:

1. This article: scope, assumptions, core model, architecture map, completion criteria.
2. [Progressive Design Main Line](01-pastebin-the-main-line-of-progressive-design.md).
3. [Review and Practice](02-pastebin-review-and-practice.md).

For optional topics, see [further practice](#further-practice). Version history, end-to-end encryption UX, collaborative editing and multi-Region stay in the [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#2-functional-boundaries); [Service targets](#3-non-functional-assumptions) |
| Estimation | [Text volume and read bandwidth](01-pastebin-the-main-line-of-progressive-design.md#2-estimates-that-change-decisions) |
| API and Data Model | [API](01-pastebin-the-main-line-of-progressive-design.md#1-requirements-and-the-external-contract); [Data model](01-pastebin-the-main-line-of-progressive-design.md#3-data-model) |
| High-Level Architecture | [Metadata and object storage](#5-target-architecture-map) |
| Deep Dive | [Viral pastes](01-pastebin-the-main-line-of-progressive-design.md#6-pressure-2--reads-and-viral-pastes); [Access control](01-pastebin-the-main-line-of-progressive-design.md#7-pressure-3--access-control-and-enumeration) |
| Trade-offs and Extensions | [Expiry and deletion](01-pastebin-the-main-line-of-progressive-design.md#8-pressure-4--expiry-deletion-and-take-down); [Variations](02-pastebin-review-and-practice.md#4-variations) |

## 1. Case portrait

| Dimension | This case |
|---|---|
| Primary archetype | Read-heavy content store (write-once blobs + small metadata) |
| Core invariants | Content, visibility, expiry and deletion status of a paste belong to one logical version; a reader never sees content whose metadata says it is deleted, expired or not visible to them |
| Quality-attribute priority | Durability → access control → abuse prevention → read latency |
| Traffic / data shape | ~10:1 read:write; median paste ~10 KB, max 1 MB on the normal path; content written once, never edited in place |
| Failure strategy | Private content is fail-closed when permission cannot be confirmed; public content may be served from a cache up to 5 min old; expired or deleted content disappears from all read paths within 5 min |
| Security boundaries | Unlisted-URL enumeration, malicious content, anonymous abuse, optional client-side encryption |
| Key patterns | Metadata / content separation, object storage, CDN for public content, signed URLs, TTL and lifecycle jobs, rate limiting |

## 2. Functional boundaries

In scope:

- Create a paste (text, optional syntax language, title) with visibility `PUBLIC`, `UNLISTED` or `PRIVATE`, and expiry (`10 min`, `1 day`, `1 month`, `never`, or "burn after reading").
- Read a paste by ID (rendered and raw).
- Owner deletes a paste; the platform takes down abusive content.
- Optional client-side encryption: the server stores ciphertext only (the key travels in the URL fragment).

Out of scope:

- Editing a paste in place or version history (see [Parking Lot](PARKING-LOT.md#1-editing-and-version-history)).
- Full-text search across pastes, comments, forks, collaboration.
- Files larger than 1 MB through the normal API (a separate direct-upload path is sketched only).
- Building the content-moderation classifier itself.

## 3. Non-functional assumptions

| Item | Assumption |
|---|---|
| Creates | Peak 1,000/s, average ~100/s → ~8.6 M pastes/day, ~3 billion per year |
| Reads | Peak 10,000/s at origin, average ~1,000/s; viral public pastes go through a CDN |
| Size | Max 1 MB on the normal path; median 10 KB, mean ~20 KB (skewed by a few large pastes) |
| Storage growth | 3 billion pastes/year × 20 KB ≈ 60 TB/year of content; metadata ~300 B each → ~1 TB/year |
| Retention | ~70 % of pastes carry an expiry ≤ 1 month; the rest are kept → long-term growth ~20 TB/year of content |
| Read latency | Public read P99 < 200 ms end to end; metadata lookup P99 < 20 ms |
| Durability | Normal failover inside the quorum: no acknowledged paste is lost. Disaster recovery from an asynchronous copy: RPO < 1 min, RTO < 1 h; object-store durability is the content source of truth |
| Deletion | Expired, deleted or taken-down content disappears from all read paths within 5 min |
| Privacy | Private reads fail-closed: if the authorization check cannot run, return an error, never the content |

## 4. Core model

| Concept | Meaning |
|---|---|
| Paste ID | 8 Base62 characters ($62^8 \approx 2.2 \times 10^{14}$), randomly assigned; not a substitute for authorization |
| Metadata | id, owner, visibility, created_at, expires_at, status (`PENDING`, `ACTIVE`, `DELETED`, `TAKEN_DOWN`), burn flag, content key, size, checksum, encrypted flag |
| Content blob | Immutable object at key `content/<id>/<random-suffix>`, written once |
| Visibility | `PUBLIC` (listed, cacheable), `UNLISTED` (anyone with the link, no response caching), `PRIVATE` (owner / allowed users only) |

Metadata is the source of truth for whether content may be shown; the blob is only bytes.

## 5. Target architecture map

```mermaid
flowchart TD
    Writer --> API[Paste API + Rate Limit]
    API --> Meta[(Metadata Store)]
    API --> Obj[(Object Storage)]
    API -.scan.-> Mod[Moderation Queue]

    Reader -->|Public| CDN[CDN for public pastes]
    Reader -->|Other reads| Read
    CDN --> Read[Read Service]
    Read --> Cache[(Metadata + small content cache)]
    Read --> Meta
    Read --> Obj
    Read --> AuthZ[Auth check for private]

    Sweeper[Expiry / Delete Sweeper] --> Meta
    Sweeper --> Obj
    Sweeper -.purge.-> CDN
```

What justifies each part of the design?

| Pressure | Mechanism |
|---|---|
| 60 TB/year of blobs bloat the database | Metadata / content separation + object storage |
| Two stores, one logical version | Write ordering: `PENDING` metadata, then the blob, then `ACTIVE` makes it visible |
| Reads at 10 k/s and viral pastes | Cache metadata, CDN only for PUBLIC |
| Private and unlisted access | Check private ACLs, randomize unlisted IDs and avoid shared caching |
| Expiry, delete, take-down within 5 min | Read-time check + sweeper + purge |
| Anonymous abuse | Rate limit + async moderation |

## 6. Core invariants

1. Metadata is the only authority for visibility, expiry and deletion; the read path checks it before returning bytes.
2. A paste becomes visible only after both the blob and the metadata are durable; an incomplete create can leave pending metadata or an orphan blob, never a visible half-paste.
3. Blobs are immutable; a key is never overwritten, so caches of content can never be "wrong", only unauthorized or expired.
4. Private content is never stored in a shared cache tier that skips the authorization check, and never on the CDN.
5. Expired, deleted or taken-down pastes stop being served within 5 min; physical deletion of bytes may lag.
6. A "burn after reading" paste is returned to at most one reader.

## 7. Core topics and links

- Metadata / blob split: [Large object and object storage](../../../03-data-and-storage/06-large-object-and-object-storage/README.md).
- IDs: [Distributed unique ID](../../../02-core-concepts/10-time-ordering-and-unique-id/03-distributed-unique-id.md); the ID strategy is shared with the [URL Shortener main line](../01-url-shortener/01-url-shortener-the-main-line-of-progressive-design.md#5-pressure-1--generating-unique-short-codes).
- Read path: [Cache read path](../../../05-general-design-patterns/01-cache-read-path/README.md), [CDN and edge delivery](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md).
- Lifecycle: [Schema evolution and data life cycle](../../../03-data-and-storage/09-schema-evolution-and-data-life-cycle/README.md).
- Abuse: [Rate Limiter case](../../01-common-basic-system/04-rate-limiter/README.md).

## 8. Completion criteria

Without the documents you can:

- Show with numbers why content leaves the database.
- Order the blob and metadata writes and state what a crash between them leaves behind.
- Explain which visibility levels may use the CDN and why.
- Bound how long a deleted paste can still be read, layer by layer.
- Implement "burn after reading" without letting two readers both see it.
- Explain what client-side encryption protects and what the server still learns.

## Further practice

[Expiry, delete and burn after reading](optional/optional-expiry-delete-and-burn-after-reading.md), [Write ordering and orphan cleanup](optional/optional-write-ordering-and-orphan-cleanup.md). See also the [case review](REVIEW.md) and [deferred design questions](PARKING-LOT.md).
