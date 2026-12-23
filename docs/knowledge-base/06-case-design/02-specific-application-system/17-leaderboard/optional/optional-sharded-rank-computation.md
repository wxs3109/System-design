# Optional: sharded rank computation

Review [sharded rankings](../01-leaderboard-the-main-line-of-progressive-design.md#9-pressure-10-players-or-many-boards--shard-the-ranking) before this exercise.

## 1. Score-range sharding in detail

1. Build an initial histogram of scores (from last season or a sample) and choose boundaries so each shard holds ~equal members, e.g. 10 shards × 50 M players each at 500 M scale.
2. A routing table `[(low, high) → shard]` lives in a small config store and is cached by updaters and API servers.
3. Each shard publishes `count` every 500 ms; the API keeps prefix sums of counts from the top.
4. Add the higher-shard population to the local zero-based `ZREVRANK` plus one. Publishing every 500 ms does not guarantee a 500 ms staleness bound. Check the watermark; exact ranks require a common snapshot.

5. `top(k)` reads the top shard; if it holds fewer than k members, continue to the next.

Boundary crossing: a total rises from 990 to 1,010. Persist a versioned move, insert on the new shard and conditionally remove the old version. Retry unfinished moves and reject stale versions. Temporary duplicates can inflate counts, so deduplicate by player ID and do not claim exact ranks until the move is reflected consistently.

Rebalancing: as the season progresses, scores drift upward; the top shard grows. Split a shard by choosing a new boundary at its median and moving members above it; update the routing table with a version; readers retry on version mismatch.

## 2. Hash sharding in detail

- Update: one shard, no moves.
- Top-K: each of $S$ shards returns top k; merge $S \times k$ entries. Cache the merged result only within the freshness budget left after ingestion and replication lag.
- Rank: $1+\sum_s a_s$, where $a_s$ counts entries ordered before this player on shard $s$. Compare higher scores first, then earlier achievement seconds, then larger fixed-width IDs. A score-only count misses ties. For counts of 0, 2 and 4, rank is 7. Parallel reads wait for the slowest shard; use a common snapshot for exact results.

## 3. Histogram / bucketed rank

Maintain `count[bucket]` for score buckets (exact per-point counts if the score range is small, e.g. 0–100,000). With a Fenwick tree, both "add one player at score s" and "count players above s" are $O(\log B)$. Exact rank within a bucket requires the bucket's members sorted; for the long tail, report the bucket range ("rank ~18.4 M, top 37%").

For example, if 400 players are in higher buckets and 80 are in this one, the rank is 401–480. The uncertainty is 79 positions, not the number of score points in the bucket.

Updates: when a player's score changes from $a$ to $b$, decrement bucket $a$, increment bucket $b$ — must be applied once per change, so drive it from the same versioned total stream.

## 4. Choosing

| Scale / need | Choice |
|---|---|
| ≤ ~100 M players, one board | Single sorted set + replicas |
| Many boards | Shard by board key |
| One huge board, exact top, approximate tail | Score-range shards for top N + histogram for all |
| One huge board, exact everywhere | Score-range shards; accept rebalancing work |

Back to the [main line](../01-leaderboard-the-main-line-of-progressive-design.md#9-pressure-10-players-or-many-boards--shard-the-ranking).
