# URL Shortener: Review and practice

Read the [main line](01-url-shortener-the-main-line-of-progressive-design.md), close it, and rebuild the design in 45 minutes.

## 1. A 45-minute interview walkthrough

| Minute | What to do | What to say |
|---|---|---|
| 0–5 | Requirements | Create, redirect, custom alias, expiry, disable. Out: editing targets, analytics product, branded domains. Ask: is the mapping immutable? Do we need per-click stats? |
| 5–10 | Estimates | 1 M redirects/s, 10 k creates/s, 100:1; 150 billion records × 500 bytes per record ≈ 75 TB; 7 Base62 chars ≈ 3.5 T codes; hot set ~10 GB fits in memory |
| 10–15 | API + data model | `POST /links` with Idempotency-Key, `GET /{code}` → 302; one table keyed by code; status and expiry on the row |
| 15–20 | Minimal design | Stateless service + one table; show the create and redirect flows |
| 20–28 | Code generation | Compare hash-truncate / random / counter ranges; pick counter ranges with permutation or random + conditional insert; aliases via conditional insert |
| 28–36 | Read scaling | Cache-Aside, Negative Cache, single-flight, in-process LRU, CDN; 301 vs 302 |
| 36–40 | Storage scaling | Shard by code; owner index separate; no cross-shard transactions |
| 40–44 | Disable + stats + abuse | 60 s shared across layers; deny list; async click log; rate limits and safety check |
| 44–45 | Wrap-up | Name what you did not build and the signal that would add it |

## 2. Follow-up questions with model answers

**Why not use MD5 of the URL as the code?** Truncating to 42 bits makes collisions likely at 150 billion links (birthday bound $2^{21} \approx 2$ million links), so a collision path is mandatory anyway; and identical URLs from different owners would share a code, breaking per-owner delete and stats. Hashing only helps if deduplication is a product requirement.

**How do you avoid two servers issuing the same code?** Each server leases a disjoint block of integers from an allocator that updates `next_block` with compare-and-set. Blocks are never reissued, so a crash only wastes IDs.

**Can people guess other users' links?** With sequential IDs, yes. Apply a keyed bijective permutation (or use random codes) and add a Negative Cache plus per-client 404 rate limits. Codes are still not secrets; private content needs authentication, not obscurity.

**301 or 302?** 302 with `max-age=0, must-revalidate` by default: browsers check again, but CDN hits still need edge logs for stats. 301 saves origin traffic but browsers may cache it for a long time and a cached copy cannot be revoked.

**A celebrity posts a link and it gets 200 k clicks/s.** The CDN absorbs most of it with up to 60 s of shared freshness; in-process LRU covers the rest; single-flight keeps database reads to one per miss window. Distributed cache key replication only if a single shard still saturates.

**How do you delete a malicious link quickly?** Write `DISABLED` to the primary, delete the cache key (twice), purge the CDN, and publish the code to the deny list every redirect instance checks. Bound deny-list lag plus edge freshness to 60 s total. If freshness cannot be established, check the primary or fail closed.

**Why can a just-created link return 404?** Its code may have been probed earlier and negatively cached; the create path deletes the negative entry. A CDN that cached the 404 needs a short negative TTL too.

**How do you expire links?** Check `expires_at` on every redirect, so correctness does not depend on cleanup. A background job deletes expired rows later to reclaim storage; codes are not reused.

**How would you go multi-Region?** Reads first: asynchronous replicas of the Link Store and caches in each Region; creates stay in one Region of record (or each Region owns a disjoint ID range). Disable propagation via the deny list event. Multi-writer for aliases is the hard part — see the [Parking Lot](PARKING-LOT.md#2-multi-region-reads-and-writes).

**What if the database is down?** Redirects for cached codes continue; misses fail fast with 503 rather than timing out; creates fail explicitly. Idempotency keys make the client retry safe.

## 3. Common mistakes

- Designing a 1 M writes/s system because "QPS is 1 M" — writes are 10 k/s.
- Using 301 and then promising disable and click stats.
- Counting clicks with a synchronous increment on the hot row.
- Forgetting the Negative Cache, letting enumeration bots hit the database.
- Sequential codes from a single auto-increment, both a bottleneck and an enumeration leak.
- Reusing codes after deletion, so an old shared link suddenly points elsewhere.
- Relying on TTL alone for the disable guarantee while choosing a 5-minute TTL.
- Calling the URL safety service on every redirect.

## 4. Variations

| Variation | What changes |
|---|---|
| Mutable target ("edit link") | Mapping no longer immutable; cache invalidation becomes the main problem; status version bumps on target change |
| Per-click analytics is the product | Every click must reach the log; no CDN caching of redirects, or CDN logs become the primary source; dedup and exactly-once aggregation matter |
| Private links (only signed-in org members) | Redirect needs authentication; CDN cannot cache publicly; per-user authorization check |
| Pastebin | Same ID and read path, but content is large; see the [Pastebin case](../02-pastebin/README.md) |
| 10× more creates | Allocator block size grows; owner index write path becomes asynchronous; storage tiering for cold links |

## 5. Self-check

1. Which estimate proves that 6 characters are not enough?
2. What exactly happens if an app instance crashes with 60,000 unused IDs in its block?
3. Why does the Negative Cache get a shorter TTL than the positive cache?
4. List every layer that can still redirect a disabled link and its time bound.
5. Why must the disable write go to the database before the cache delete?
6. When can clicks be lost, and why does this not slow down redirects?
7. What is the one store feature a Link Store must have for aliases?
8. Which component would you remove first if traffic were 1,000 redirects/s?

Passing standard: you rebuild the architecture map from the minimal table, and every component you add names the pressure and the invariant behind it.
