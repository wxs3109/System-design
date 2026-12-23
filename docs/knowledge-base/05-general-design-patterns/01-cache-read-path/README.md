# Cache Read Path

A cache can reduce read latency and database load when many callers ask for the same data. First try a better index, a smaller query or a read replica. If those meet the target, caching may add more complexity than value.

## From direct reads to cache-aside

```mermaid
flowchart TD
  C[Client] -->|request| S[Service]
  S -->|lookup or fill| K[Cache]
  S -->|read on miss or commit write| D[Database]
  S -->|authorized response| C
```

Without the cache, the service reads the database directly. Add a [distributed cache](../../04-Infrastructure-Components/04-distributed-cache/README.md) only when repeated queries approach a capacity or latency limit and you can explain what happens on a miss, a stale hit and a complete outage.

The database owns business facts. Cached copies must be reconstructible. The service owns key selection, authorization, freshness and fallback limits. Losing the cache must not bypass a deletion or overload the database.

## Hits, misses and writes

- **Hit:** derive a key from the tenant, object and representation. Validate access and any required version before returning the value. A matching key alone is not authorization.
- **Miss:** fetch the authoritative result, check access, then try to fill the cache with a time to live (TTL). If the fill fails, the successful database read can still satisfy the request.
- **Write:** commit the database transaction first. Then invalidate or update the affected entries. Write success means the authoritative fact committed, not that every cache has already caught up.

| Pattern | Who loads a missing value? | Trade-off |
|---|---|---|
| Cache-aside | Application service | Explicit key, timeout and fallback rules; callers implement them consistently |
| Read-through | Cache layer or shared loader | Simpler caller, but authorization context and load failures may be less visible |

Both approaches can generate a burst of database reads on a hot miss. Neither automatically prevents stale data.

## Concurrent misses and late fills

Two different races matter: many readers can overload the database, and one slow reader can undo an update. Limiting database traffic solves only the first problem.

### A hot key expires

Coalesce simultaneous loads of the same key so only a bounded number reach the database. Add jitter to TTLs to spread expiration across different keys. Limit fallback concurrency globally and per tenant. If the contract permits it, serve an older value briefly while refreshing.

### An old read overwrites a newer value

Request A reads version 7 from the database and pauses. B commits version 8 and updates the cache. If A fills the cache unconditionally, it replaces version 8 with version 7.

Compare and write atomically, accepting only a newer source version. If B deletes the key instead, the empty cache no longer remembers version 8. Retain a minimum acceptable version through the race, validate against the authoritative source, or explicitly budget for the stale window. A cache eviction can also remove a version guard stored only with the value.

## Freshness, deletion and permission revocation

Define separate deadlines for ordinary updates, deletion and loss of access. A profile photo may be a minute old while a revoked permission must take effect before the next protected read.

A fixed TTL limits the lifetime of one fill, not the time since the database commit. A delayed read can insert an old value after invalidation and restart the timer. Include source lag, delayed fills and any stale-on-error allowance when calculating the maximum age.

If expiry alone cannot meet the deadline, use [reliable publication](../03-reliable-event-publishing-path/README.md) for versioned invalidation events. Monitor their delay, retry missed deliveries and reconcile affected keys. For immediate revocation, check current access before serving data and fail closed if the check cannot be completed. An asynchronous event alone cannot guarantee immediate removal.

## Failure and recovery

| Failure | Observable symptom | Safe response |
|---|---|---|
| Cache timeout | Unknown result, not a confirmed miss | End the cache attempt quickly and bound fallback |
| Many simultaneous expirations | Misses and database traffic spike | Coalesce loads, throttle and reduce optional work |
| Database slowdown | Miss requests pile up | Cap concurrency and respect request deadlines |
| Invalidation lost | Readers see an older version | Verify versions and repair the affected keys |
| Full cache loss | Near-zero hit rate | Warm popular keys gradually within the database budget |
| Access revoked | Old objects may remain stored | Enforce current permissions regardless of cache state |

Longer TTLs save reads but can extend staleness. Caching complete objects saves a second lookup but multiplies invalidation work. Caching IDs or small projections reduces copied data at the cost of another read. Returning a stale value improves availability only when the value is still safe to use.

## Measuring the result

Separate hits, misses, timeouts and errors. Track latency for each, database queries and connections caused by misses, the hottest keys and per-key fallback concurrency. Measure time from an authoritative change to the last stale response.

Test a cold cache, a popular key expiring, a late fill and a lost invalidation. Verify that the database stays within its budget and that access checks still hold while the hit rate recovers.

## Interview checklist

- [ ] Which repeated query justifies caching?
- [ ] Can the key distinguish tenants and response variants?
- [ ] What prevents a late fill from restoring a deleted value?
- [ ] How long may display data be stale, and when must revocation take effect?
- [ ] What limits database load during a total cache outage?
- [ ] Which decisions, such as inventory deductions or balance changes, still require authoritative state?
