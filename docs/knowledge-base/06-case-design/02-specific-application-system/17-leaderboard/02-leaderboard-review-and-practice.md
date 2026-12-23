# Leaderboard: review and practice

Read the [Progressive Design Mainline](01-leaderboard-the-main-line-of-progressive-design.md), close it, answer from memory.

## 1. A 45-minute interview walkthrough

| Minute | What to do | Key sentences |
|---|---|---|
| 0–5 | Clarify | "Global board or also friends/regions? Score = sum or best? Tie rule? Seasons? How fresh?" Fix 25 M DAU, 25k writes/s, 10k reads/s, ≤ 1 s freshness, monthly seasons. |
| 5–9 | Estimate | 50 M × 100 B ≈ 5 GB → fits in one node; 35k requests/s → benchmark one primary. |
| 9–12 | API | Server-to-server score API with `event_id`; top-k; rank with neighbors; `as_of`. "Clients never send scores." |
| 12–16 | SQL baseline | `ORDER BY` fine for Top-K; `COUNT(*)` rank is O(n). |
| 16–22 | Sorted set | Commands and complexity; skip list with spans; alternatives (order-statistic tree, bucket counts). |
| 22–29 | Durability | Event DB as truth with unique `event_id`; CDC updater writes absolute totals; replica; rebuild time; failure windows. |
| 29–33 | Ties | Composite score, 53-bit limit; or shared ranks with `ZCOUNT`. |
| 33–36 | Seasons | Key per season, grace period, freeze, archive, corrections; rolling windows cost. |
| 36–39 | Hot reads | Top-100 cache within the freshness budget; replicas for rank. |
| 39–44 | 10× | Hash vs score-range sharding, rank math, approximate rank for tail. |
| 44–45 | Wrap up | Failures and parked items. |

## 2. Follow-up questions with model answers

**Q1. Why not compute ranks in SQL with an index?**
The index gives Top-K cheaply, but "how many rows are above me" is a count over up to 50 M entries per query when the index lacks subtree counts. At 5,000 rank queries/s it is far too slow, and caching ranks fails because each update shifts many ranks.

**Q2. What if Redis loses data?**
The event DB holds deduplicated events and totals. The updater's current position may be ahead of the promoted replica. Replay from a checkpoint known to be on that replica, or rebuild from a consistent database snapshot and catch up from its watermark (~2 minutes for 50 M entries). Serve the last snapshot marked stale during recovery.

**Q3. Why `ZADD` the absolute total instead of `ZINCRBY`?**
Increments are not idempotent: a replayed stream message would double-count. Writing the total computed in the DB transaction converges no matter how many times it is applied; a version guards against older totals arriving late.

**Q4. Two players have the same score. Who ranks higher?**
Earlier achievement wins. Encode $s \times 2^{22} + (T_{\max} - t)$ for $0 \le s < 2^{31}$ and a 22-bit time offset. For equal composites, sort fixed-width player IDs in descending byte order. The API adds one to the zero-based sorted-set position.

**Q5. How do you reset for a new season?**
No reset: a new key per season. Old season gets a grace period for in-flight matches, then is frozen and archived to a table; memory is released after retention.

**Q6. How do you show "rank among my friends"?**
For a few hundred friends: fetch friends' scores with `ZMSCORE` (or from the totals table) and sort in the service — $O(f \log f)$ per query. Maintaining a sorted set per user is fan-out on write and only worth it for very hot views. See the variation table.

**Q7. How do you shard 500 M players?**
Score-range shards with cached counts per shard: add the one-based local rank to the higher-shard counts. Stale counts give approximate ranks. Top-K may need several shards. Boundary crossings are moves; rebalance ranges as the distribution shifts. Hash sharding is simpler for writes but every rank query fans out to all shards.

**Q8. What is approximate rank and when is it acceptable?**
Keep exact ranks for the top N and a histogram of counts per score bucket for everyone. With $H$ players above a bucket containing $B$ players, report the interval $H+1$ through $H+B$. Even a single score value can have millions of tied players. Acceptable when the product shows percentiles to the long tail.

**Q9. How do you prevent cheating?**
Structurally: scores only from the game server, authenticated; per-player rate limits; plausibility checks (points per match within bounds) that quarantine outliers. Behavioural anti-cheat is a separate system.

**Q10. How do you support "last 7 days" boards?**
Aggregate raw points from daily partitions or maintain a rolling total in a windowed stream job. Use `ZUNIONSTORE` only on separate raw-score boards, never on timestamp-encoded composites. Rebuild the composite using the time the player reached the window total, then break remaining ties by descending player ID.

## 3. Common mistakes

- Letting the client submit its score.
- Using the in-memory store as the only copy of scores.
- `ZINCRBY` on retried events.
- Ignoring ties or proposing a composite that exceeds double precision.
- Resetting a board in place at season change.
- Sharding by player hash and not noticing every rank query becomes a fan-out.
- Sharding at 5 GB without need.
- Caching per-user rank with a long TTL and showing confusing jumps.

## 4. Variations

| Variation | What changes |
|---|---|
| Friend leaderboards | Read-time sort of friends' scores; precomputed only for heavy users |
| Regional / per-mode boards | Many keys; shard by board key; a player updates several boards per match |
| Best score instead of sum | `max` update; still idempotent; tie-break by time of the best score |
| Rolling window (24 h / 7 d) | Per-period raw-score boards or stream windows, then reapply the tie rule |
| Hundreds of millions of players | Score-range shards + approximate tail ranks |
| E-sports live tournament | Small board, extreme reads: push updates to viewers via pub/sub, CDN for snapshots |

## 5. Self-check

1. Compute memory and ops/s; is one node enough?
2. Write the commands for update, top-10, rank and neighbors with complexities.
3. Draw the write path and mark where duplicates are absorbed.
4. Build a composite score for "earlier wins"; check the bit budget.
5. Describe season close: grace, freeze, archive, corrections.
6. Compute rank of a player under score-range sharding.
7. What does the user see if the sorted set is lost, and for how long?
8. When would you accept approximate ranks?

Passing standard: rebuild the architecture and both paths in 10 minutes, answer 6 of 8.
