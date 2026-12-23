# Pastebin: Review and practice

Read the [main line](01-pastebin-the-main-line-of-progressive-design.md), close it, and rebuild the design in 45 minutes.

## 1. A 45-minute interview walkthrough

| Minute | What to do | What to say |
|---|---|---|
| 0–5 | Requirements | Create, read, visibility levels, expiry, burn-after-reading, delete. Out: editing, search, collaboration. Ask: max size? private sharing? |
| 5–10 | Estimates | 1 k creates/s, 10 k reads/s; 20 KB mean → 60 TB/year content vs 1 TB metadata; 1 MB viral paste → CDN |
| 10–15 | API + model | POST with Idempotency-Key, GET rendered/raw, DELETE; metadata row + immutable blob key |
| 15–22 | Split storage | Why blobs leave the DB; PENDING → PUT → ACTIVE; what a crash leaves |
| 22–30 | Read path | Metadata cache, small-content cache, CDN only for public; Cache-Control by visibility |
| 30–36 | Access control | Fail-closed private reads, 404 not 403, unguessable IDs, short pre-signed URLs |
| 36–41 | Lifecycle | Read-time expiry check, sweeper, purge; per-layer 5-min bound; burn via conditional update |
| 41–44 | Abuse | Rate limits, async moderation, sandbox domain for raw, client-side encryption limits |
| 44–45 | Wrap-up | [Parking Lot](PARKING-LOT.md) items and their triggers |

## 2. Follow-up questions with model answers

**Why not store content in the database?** 60 TB/year of bytes nobody indexes; replication, backups and cache memory are wasted on it, and large reads contend with small metadata lookups. Object storage is cheaper and more durable per byte. Tiny pastes may be inlined as an optimization.

**What if the server crashes between uploading the blob and writing metadata?** The paste is `PENDING` (or has no row); it is never visible. Retry with the same idempotency key to resume a live attempt. After one hour, the cleaner marks the row `DELETED` only if it is still `PENDING` with the same `content_key`, then deletes that blob. An expired attempt requires a new key.

**How do you make expiry exact?** Check `expires_at` on every origin read. Cap public `max-age` and any pre-signed read URL lifetime at `min(300 − metadata age, expires_at − now)` seconds. This prevents a cached metadata entry and a fresh edge copy from each using the full five-minute deletion budget. Cleanup only reclaims storage.

**How do you implement burn after reading?** A conditional update `ACTIVE → DELETED` is the claim; only the winner reads the blob. Never cache it. Trade-off: if delivery fails after the claim, the paste is gone (at most once).

**How do you add one-time links that survive link-preview bots?** Bots fetch URLs pasted in chat apps and would burn the paste. Require an explicit click (a confirmation page that does a POST) before the claim.

**How do you support version history?** Blobs are already immutable; add a `versions` table and make metadata point to the current version. Then deletion must cover all versions. See the [Parking Lot](PARKING-LOT.md#1-editing-and-version-history).

**What does encryption give the user?** With client-side encryption and the key in the URL fragment, the server cannot read content; it still sees metadata. Moderation becomes impossible for those pastes, so rate limits and reports carry more weight.

**How do you handle a 50 MB log upload?** Not through the API: issue a pre-signed multipart upload URL, commit metadata after the object store confirms, and treat it as the large-object path.

## 3. Common mistakes

- Putting private or unlisted content on a public CDN.
- Returning `403` for private pastes, which confirms they exist.
- Relying on a nightly job for expiry, so expired pastes stay readable for hours.
- Writing metadata `ACTIVE` before the blob is durable.
- Treating object-store lifecycle rules as the deletion mechanism, though they cannot see visibility or take-down status.
- Serving raw user content from the main domain with a sniffable content type (XSS).
- Promising "exactly once" for burn-after-reading.

## 4. Variations

| Variation | What changes |
|---|---|
| Image / file sharing | Larger objects, direct upload, thumbnails pipeline, per-type moderation |
| Code snippets with forks | Fork = new metadata pointing to the same blob; reference counting before blob deletion |
| Team-private workspaces | Tenant model, ACL inheritance, audit — see [Multi-tenant data layout](../../../03-data-and-storage/08-multi-tenant-data-layout/README.md) |
| Short links only | The [URL Shortener](../01-url-shortener/README.md) — content is a URL, not a blob |

## 5. Self-check

1. Which number forces content out of the database?
2. What exactly does a crash leave after each step of the create flow?
3. Which `Cache-Control` does each visibility get, and why?
4. List every place deleted content can still be read and its bound.
5. What happens to private reads when the auth service is down? To public reads?
6. Why can the content cache skip invalidation?
7. How do you stop two readers from both seeing a burn-after-reading paste?
8. What does the server still learn about an encrypted paste?
