# Optional: Disable and the stale-cache window

Read only if you want the race windows behind section 8 of the [main line](../01-url-shortener-the-main-line-of-progressive-design.md).

## 1. The guarantee

Within 60 s of a successful disable call, no redirect returns the old target. Normal staleness for other changes (expiry is checked inline, so only status matters) may be 5 min.

## 2. The read-old-then-set race

```mermaid
sequenceDiagram
    participant R as Redirect (miss)
    participant D as Link Store
    participant K as Cache
    participant A as Disable API
    R->>D: read code (ACTIVE)
    A->>D: write DISABLED
    A->>K: delete code
    R->>K: SET code = ACTIVE (TTL 5 min)
```

After the delete, a slower reader repopulates the stale value for up to 5 minutes. Mitigations:

- Delayed second delete (~2 s after the first), which closes the window in practice but not in theory (a reader paused for longer).
- Versioned set: the cache only accepts `SET` if `status_ver` is not lower than what it holds; requires a cache with compare-and-set scripts.
- Deny list: independent of cache ordering; the actual guarantee.

## 3. The deny list

- On disable, after the database write, publish `(code, status_ver)` to a small topic.
- Every redirect instance subscribes and keeps the last hour of disabled codes in memory (thousands of entries, kilobytes).
- On every redirect, check the deny list before returning a 302.
- A starting instance loads a snapshot of the list before it receives traffic.
- An instance that falls behind the topic by more than ~30 s marks itself unhealthy and leaves the load balancer pool, so a lagging consumer cannot silently violate the bound.
- After an hour, all caches with TTL ≤ 5 min have expired, so entries can be dropped.

## 4. The CDN layer

The edge is outside the deny list. The 302 response uses `s-maxage` for the remaining disable budget (at most 60 s minus the age of the last fully applied disable cutoff), capped again by time to link expiry. A 30 s delay at the origin leaves at most 30 s at the edge. As in the main line, the purge call usually makes it seconds, but purge APIs are asynchronous and best effort, so the guarantee must not depend on them. If the business needs < 60 s, lower max-age and accept more origin traffic: at 1 M/s with a 90 % hit rate, halving max-age roughly doubles origin misses for the long tail.

## 5. Verification

- A test that disables a hot code under load and measures the last 302 seen per layer.
- Metric: deny-list consumer lag per instance.
- Alert if any redirect for a disabled code is observed after 60 s (sample CDN logs).
