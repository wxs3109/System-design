# Caching, replicas and consistency

## What to cache

| Data | Key Example | TTL | Reason |
|---|---|---:|---|
| Current follow list | `following:{user_id}` | 1–5 minutes | Used for multiple homepage queries |
| Post text | `post:{post_id}` | 5–30 minutes | The same popular Post is read by multiple people |
| Home page first screen | `feed:first:{user_id}` | 10–30 seconds | Reduce repeated refresh pressure |

The first screen cache cannot set a very long TTL, otherwise the visibility delay for new posts, deleted posts, and unfollowed posts will be too large.

## Cache-aside

1. Check Redis first.
2. Query the read replica when there is a miss.
3. Populate Redis with a randomized TTL to spread expirations.
4. Limit Database Fallback concurrency when Redis fails to prevent all requests from being pushed to the database at the same time.

## Replication lag

Post or Follow has been committed in Primary, which does not mean that Read Replica is immediately visible. This version accepts short-lived Eventual Consistency and records Replication Lag:

- Latency within budget: read from replica normally.
- Latency exceeds budget: choose a caught-up replica or use a sufficiently fresh cache entry.
- Refresh immediately after the user has just finished following: You can carry short-term consistency tokens and return to the primary database once if necessary.

## Post deletion and unfollowing

Invalidate affected entries after commit. A first-page cache supplies candidates, not proof of visibility. Before serving, check deletion and the start of the current follow interval against data fresh enough for the visibility target. A minutes-long body TTL alone cannot meet a seconds-long removal target.

Return the commit position to the writer. For a subsequent read, bypass stale caches and use a replica that has applied that position, or read the primary within a bounded fallback budget. Other readers may see stale state only within the stated lag budget. If freshness cannot be verified, omit the candidate rather than extending its lifetime.

Immediate removal for every observer requires an authoritative check or equivalent synchronization. Asynchronous invalidation alone cannot provide it.

[Back to the version guide](README.md)
