# Caching and invalidation

## Cache ownership

Caches accelerate reads. Rebuild them from persistent data after a loss. When cached data conflicts with the Post or Follow store, use the authoritative record.

This version caches five types of data:

| cache | key example | value |
|---|---|---|
| Post | `post:123` | Text, deletion status, post_version |
| Feed Head | `feed:Bob:head` | Recent `(post_id, rank_time, follow_id)` entries and the head's `feed_version` |
| Author Timeline | `author:Alice:timeline` | Recent timeline item, timeline_version |
| Following | `following:Bob` | author_id, follow_id, followed_at, follow_version |
| Author Mode | `mode:Alice` | Current mode, mode history window, mode_version |

Feed Head and Author Timeline cache IDs and candidate metadata, not post bodies. Feed Head also keeps the follow interval for each WRITE candidate. Cache post text separately so readers can share it.

## Why TTL is not enough

Assume the Feed Head TTL is 5 minutes, but the Freshness SLO requires 99% of regular author posts to be visible within 10 seconds.

If the FeedItem is persisted and cache updates and deletions fail, Bob may continue to read 5 minutes old data. TTL alone cannot meet the 10-second goal.

Therefore caches need to be proactively invalidated and use versions or watermarks to detect stale data.

## Feed version

Each user maintains a monotonically increasing `feed_version`:

1. Commit Bob's new FeedItem, increment `feed_version` and record `FeedChanged` in a local outbox atomically. A duplicate write must not repeat the version change.
2. Relay the event. The cache consumer invalidates the old key or advances the cached version without moving it backward.

Feed Head value brings its own version. When reading, if the cached version is smaller than the currently visible feed_version, the cache is considered a miss and rebuilt from the FeedItem Store.

To avoid querying the version database for every request, version events can be synchronized to a small, highly available Version Cache. When the Version Cache is uncertain or lagging behind, the system should query the Authoritative Version Store instead of blindly trusting the old Feed Head.

## Post cache

Example cached post:

| Field | Example |
|---|---|
| post_id | post-123 |
| author_id | Alice |
| body | Hello |
| rank_time | 10:00 |
| deleted_at | null |
| post_version | 4 |

To read, use cache-aside: check the cache first, and load from the Post Store if there is a miss.

The cache can be warmed up after a new Post is committed, but a cache write failure cannot cause the post to fail because the Post has been persisted.

## Feed Head Cache

You can use Redis Sorted Set or ordered list:

- Member: `post_id`. Redis orders members with equal scores as strings, so use fixed-length IDs (for example, padded with leading zeros). Then the string order is the same as the `post_id` order in the sort key;
- Score: `rank_time`;
- Head metadata: `feed_version`;
- Per-candidate metadata: `follow_id`, for example in a companion hash keyed by `post_id` for the same feed version.

If an interval ID is missing, reload the candidate from the FeedItem Store. Do not assume it belongs to the current interval.

Only the most recent 200 to 1,000 candidates are retained. Older FeedItems are still in persistent storage.

A fixed "page 1, page 2" response cannot be cached because the new Post changes all page boundaries. After caching the ordered ID header, the service still selects the range based on the cursor.

## Author Timeline Cache

Author Timeline persists for all Posts, but the homepage pull only reads READ Posts.

The cache entries include post_id, rank_time, distribution_mode and mode_version, and carry `timeline_version`.

After Timeline Worker writes to the persistent index, it publishes TimelineChanged through Outbox. The cached version must be rebuilt if it is lower than the latest timeline_version.

## Following Caching

Following cache can't just save author_id, but also:

- follow_id;
- followed_at;
- follow_version.

On follow or unfollow, commit the interval change, the follower's next `follow_version` and the outbox event together. Then update the Following index and its applied version asynchronously. Read the Authoritative Store when the cached version is lagging behind.

This ensures that when Bob unfollows Alice and follows Alice again, the FeedItem corresponding to the old follow_id will not reappear due to cache staleness.

## Author Mode Cache

Based on Bob's Following list, the Feed Query Service reads in batches the mode history of the authors of interest within the Feed retention window, and determines which Author Timelines need to participate in the pull.

Cache the distribution mode and its history by `author_id`, not by follower:

- key: `mode:Alice`;
- value: current mode, READ interval intersecting the feed window, mode_version.

Author mode cannot be copied into each follower's Following cache. Otherwise, when Alice switches modes, millions of follower caches need to be invalidated, causing another huge fan-out.

AuthorModeChanged only updates Alice's own mode key. All followers share this cache the next time they read it.

## What cache changes occur when new posts are made?

### WRITE posts

1. Commit the post and outbox event together.
2. The timeline worker advances `timeline_version`. Independently, the fan-out coordinator creates batches for eligible followers.
3. Batch workers write candidates and advance each recipient’s `feed_version`. `FeedChanged` invalidates affected feed heads.

### READ posts

1. Commit the post and outbox event together.
2. The timeline worker updates the timeline and its version, then publishes `TimelineChanged` to invalidate the cached timeline.
3. The coordinator skips fan-out. Readers pull from the refreshed timeline according to their active follows and the author’s mode history.

## Delete post

After Alice deletes post-123:

1. Post Store soft delete and increment post_version.
2. The PostDeleted Outbox event invalidates the Post cache.
3. Cache a short-lived deletion tombstone so repeated lookups do not hit the Post store.
4. Old IDs in Timeline and Feed Head can be cleaned up asynchronously.
5. Always filter deleted Post when assembling the home page.

The removal target is 99% within five seconds. A stale version cache can miss an invalidation too. Limit the age of visibility evidence, consult the authoritative store when needed and omit unverifiable candidates. Do not scan millions of feed caches synchronously.

## Unfollowing an author

After Bob unfollows Alice:

1. Follow Store ends the current follow_id and increments follow_version.
2. FollowEnded event updates Following, Followers and Version Cache.
3. following:Bob and feed:Bob:head are invalid.
4. The read path only accepts the currently valid follow_id.
5. Background cleaning of old FeedItem.

A version mismatch triggers an Authoritative Read when cache events are temporarily delayed. The system cannot continue to display cached results when it knows that the version is out of date.

## TTL

Active invalidation and version checking take care of freshness, and TTL is the last resort in case of omissions. TTL plus Jitter to prevent a large number of keys from expiring at the same time.

| Caching | Example TTL |
|---|---|
| Post | Minutes to hours |
| DELETED tombstone | tens of seconds to minutes |
| Feed Head | Minutes |
| Author Timeline | Tens of seconds to minutes |
| Following | A few minutes |
| Author Mode | Tens of seconds to several minutes |

## Three Cache Failure Patterns

- Hot-key Cache Stampede: Use Singleflight to merge concurrent Cache Fill when the Hot Key expires.
- Repeated Miss for Missing Key: Non-existing or deleted Post uses short TTL Negative Cache.
- Cold-cache Overload: TTL plus Jitter, and limit the concurrent amount of database access when Cache fails.

## Cache failure recovery

- Feed Head rebuilt from FeedItem Store.
- The Author Timeline cache is rebuilt from the persistent Timeline.
- The Following cache is rebuilt from the Following index and verified with Follow Store if necessary.
- Post cache is rebuilt from Post Store.
- Use batched warm-up to process hot keys, and all application instances cannot load data from the authoritative store at the same time.

## Key indicators

- Each cache hit rate and Database Fallback QPS;
- Number of times the cached version lags behind;
- FeedChanged, TimelineChanged, FollowChanged event age;
- Hot key QPS;
- Invalidation and rebuild failures;
- Database P99 latency on cache failure.

## Key takeaways

1. **Treat caches as copies.** The Post and Follow stores decide visibility.
2. **Cache candidates separately from bodies.** Keep ordering metadata with each candidate and `follow_id` with each WRITE candidate.
3. **Check freshness.** Invalidate on change, compare versions and bound the age of the evidence used for visibility decisions.
4. **Apply deletions and unfollows first.** Remove obsolete candidates asynchronously.

[Back to the version guide](README.md)
