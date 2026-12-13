# Optional: sharded rank computation

Read after section 9 of the main line, when the interviewer asks for 10× or more.

## 1. Score-range sharding in detail

1. Build an initial histogram of scores (from last season or a sample) and choose boundaries so each shard holds ~equal members, e.g. 10 shards × 50 M players each at 500 M scale.
2. A routing table `[(low, high) → shard]` lives in a small config store and is cached by updaters and API servers.
3. Each shard publishes `count` every 500 ms; the API keeps prefix sums of counts from the top.
4. `rank(p)` = prefix count of shards above p's shard + local `ZREVRANK` + 1. The prefix count may be up to 500 ms stale: rank error is bounded by players who crossed boundaries in that window, usually tiny.
5. `top(k)` reads the top shard; if it holds fewer than k members, continue to the next.

Boundary crossing: player total goes from 990 to 1,010 across boundary 1,000. Updater writes the new total to the new shard first, then removes from the old one. In between the player appears twice; `top(k)` readers deduplicate by player id when merging, and the published shard counts may count the player twice for one refresh interval (rank error of 1 for players below, within the stated staleness). A retry re-runs both steps idempotently.

Rebalancing: as the season progresses, scores drift upward; the top shard grows. Split a shard by choosing a new boundary at its median and moving members above it; update the routing table with a version; readers retry on version mismatch.

## 2. Hash sharding in detail

- Update: one shard, no moves.
- Top-K: each of $S$ shards returns top k; merge $S \times k$ entries. Cache for 1 s.
- Rank: $\sum_s$ `ZCOUNT(shard_s, (score, +inf))` + tie handling. $S$ parallel calls; p99 is the slowest shard. Mitigate with hedged requests or a periodically refreshed histogram per shard (then rank is approximate).

## 3. Histogram / bucketed rank

Maintain `count[bucket]` for score buckets (exact per-point counts if the score range is small, e.g. 0–100,000). With a Fenwick tree, both "add one player at score s" and "count players above s" are $O(\log B)$. Exact rank within a bucket requires the bucket's members sorted; for the long tail, report the bucket range ("rank ~18.4 M, top 37%").

Updates: when a player's score changes from $a$ to $b$, decrement bucket $a$, increment bucket $b$ — must be applied once per change, so drive it from the same versioned total stream.

## 4. Choosing

| Scale / need | Choice |
|---|---|
| ≤ ~100 M players, one board | Single sorted set + replicas |
| Many boards | Shard by board key |
| One huge board, exact top, approximate tail | Score-range shards for top N + histogram for all |
| One huge board, exact everywhere | Score-range shards; accept rebalancing work |

Back to the [main line](../01-leaderboard-the-main-line-of-progressive-design.md#9-pressure-10-players-or-many-boards--shard-the-ranking).
