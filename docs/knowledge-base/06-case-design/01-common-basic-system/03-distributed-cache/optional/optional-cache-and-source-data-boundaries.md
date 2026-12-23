# Optional: cache and source data boundaries

The [cache-aside pattern](../../../../05-general-design-patterns/01-cache-read-path/README.md) keeps the database authoritative. What can a reader still see after a successful write?

## Read and write order

- **Read:** return a valid hit. On a miss, read the source and try to fill the cache. A failed fill need not fail the read.
- **Write:** commit the source update first, then invalidate the cache. A failed invalidation does not roll back the committed write.

## Why commit before invalidating?

If the writer deletes first, a reader can miss, read the still-current `v1` and refill it before the writer commits `v2`. No later invalidation removes that stale entry.

Committing first avoids this ordering but **does not close the stale-read window**. Readers can hit `v1` between the commit and invalidation. If invalidation fails, the cached value can survive until expiry.

## A late fill can outlive a successful invalidation

1. Reader A misses, reads `v1` from the database and pauses.
2. Writer B commits `v2` and invalidates the cache.
3. Reader A resumes and fills the empty cache with `v1`.

TTL starts at fill time, not commit time. A source-relative staleness bound must include the maximum delay of in-flight fills and any source replica lag. Storing a version only on the cached value cannot prevent this race: deletion removes the version too.

## Choose the guarantee

| Mechanism | Benefit | Limit |
|---|---|---|
| Short TTL | Limits residence after a fill | Does not prevent races; increases origin traffic |
| Bypass after writing | Read-your-writes from a source that includes the commit | Other readers may still see stale data |
| Conditional fill | Reject fills below a known version floor | Check atomically and keep the floor across deletion until all older fills are impossible |
| Durable invalidation event | Retry a failed deletion | Consumers must handle delayed, duplicate and out-of-order events |
| Authoritative read | Use the source's consistency guarantee | No cache speedup |

If a permission revocation requires linearizable reads, use a source that provides them. A second delayed delete cannot provide that contract.
