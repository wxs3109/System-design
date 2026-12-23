# Leaderboard: progressive design

Assumptions are fixed in the [README](README.md#acceptable-nfr-design-assumptions).

## 1. Fix the contract

```text
POST /internal/v1/scores        (game server only, mTLS)
  { event_id, player_id, season_id, points, ended_at }
  → 202 Accepted (including an identical retry)
  → 409 Conflict if the same ID carries a different result

GET /v1/leaderboards/{season}/top?k=10
  → [ { rank, player_id, score } ... ], as_of

GET /v1/leaderboards/{season}/players/{player_id}
  → { rank, score, neighbors: [ ±5 ] }, as_of
```

Decisions:

- **The client never submits a score** (invariant 1). The game server, which ran the match, posts the result. This removes the most common cheating vector by design; anti-cheat beyond that is parked.
- Writes carry `event_id`; retries are safe (invariant 2).
- Ranks are 1-based with a declared tie rule; responses include `as_of` so the client can show "updated 2 s ago" when serving from cache or a stale snapshot.
- `points` is an increment (match points), so the score is an aggregate. If the game uses "best single score" instead, the update becomes `max`, which is also idempotent by nature.

## 2. Estimates that change decisions

| Quantity | Calculation | Result | Decision |
|---|---|---|---|
| Write peak | 25 M × 10 / 86,400 × ~9 | ≈ 25,000/s | Benchmark the update path, including replication |
| Read peak | 25 M × 4 / 86,400 × ~9 | ≈ 10,000/s | Top-K is one hot key; cache it |
| Board memory | 50 M × ~100 B (member id + score + skip-list/hash overhead) | ≈ 5 GB | Fits in one node's memory → no sharding yet |
| Single-node ops | 25k updates + 10k reads per second | ≥ 35k/s needed | Measure headroom with the actual mix of commands |
| Event log | 250 M/day × ~100 B | ≈ 25 GB/day, ~750 GB/season | Durable log/DB, partitioned by season and player |
| Rank query | $O(\log n)$ on 50 M | Logarithmic | Measure tail latency under load |

The decision: start with one in-memory sorted set per season for the stated scale; sharding is introduced only as the scale pressure in [section 9](01-leaderboard-the-main-line-of-progressive-design.md#9-pressure-10-players-or-many-boards--shard-the-ranking).

## 3. Minimal system: relational table

```sql
-- One existing row per (season_id, player_id).
-- Persist the second when the new total was first reached.
UPDATE player_score
SET score = score + :points, reached_s = :t
WHERE season_id = :s AND player_id = :p AND :points > 0;

SELECT player_id, score FROM player_score
WHERE season_id = :s
ORDER BY score DESC, reached_s ASC, player_id DESC LIMIT 10;

SELECT COUNT(*) + 1 FROM player_score
WHERE season_id = :s AND (
    score > :my_score
    OR (score = :my_score AND reached_s < :my_time)
    OR (score = :my_score AND reached_s = :my_time AND player_id > :p)
);

```

Use the same bytewise ID ordering in SQL and the ranking store. With an index on `(season_id, score DESC, reached_s ASC, player_id DESC)`, Top-10 is cheap. The problem is rank-of-user: `COUNT(*)` of everyone above me scans up to 50 M index entries — hundreds of milliseconds to seconds, at 5,000 such reads/s. Caching rank does not help because every update shifts many ranks. A conventional B-tree without subtree counts cannot answer "position of this entry" in $O(\log n)$.

Good enough for small games (< 1 M players) or for a nightly batch rank. Not for real-time ranks of 50 M players.

## 4. Pressure: rank-of-user must be O(log n) → in-memory sorted set

### Minimal mechanism

A sorted set keeps members ordered by score with an index from member to score. Redis implements it as a skip list plus a hash table; the skip list stores span counts per level, which makes rank queries logarithmic.

| Operation | Redis command | Complexity |
|---|---|---|
| Set absolute score | `ZADD lb:{season} composite player` | $O(\log n)$ |
| Top-K | `ZREVRANGE lb:{season} 0 k-1 WITHSCORES` | $O(\log n + k)$ |
| Rank of player | `ZREVRANK lb:{season} player` returns zero-based position $i$; display $i+1$ for a ranked player | $O(\log n)$ |
| Neighbors | `ZREVRANGE lb:{season} start stop` where $start=\max(0,i-5)$ and $stop=i+5$ | $O(\log n + 10)$ |
| Encoded score | `ZSCORE lb:{season} player` | $O(1)$ |

Alternatives: a balanced order-statistic tree in your own service (same complexity, more code), or a bucketed count array by score (fast when the score range is small, e.g. 0–10,000: count players with higher scores, then add one and the count ahead within the tied score, using a Fenwick tree for $O(\log S)$). Redis is the standard interview example; name it as an example, not a requirement.

The data structure bounds the work, not the elapsed time. Cost: the board lives in memory; a crash loses it unless something else is the truth.

## 5. Pressure: the memory store crashes → event log as truth, board as derived view

```mermaid
sequenceDiagram
    participant GS as Game server
    participant API as Score API
    participant DB as Event log / score DB
    participant U as Score updater
    participant Z as Sorted set
    GS->>API: result(event_id, player, points)
    API->>DB: Commit new event and total atomically
    DB-->>API: committed
    API-->>GS: 202 Accepted
    DB-->>U: change stream (CDC)
    U->>Z: ZADD lb:{season} composite player
    U->>Z: WAIT 1 100
    Z-->>U: Replica acknowledgement count
    Note over U,Z: p99 < 1 s end to end
```

- The **durable store** holds the events and per-player totals (invariant 2 via a unique constraint on `event_id`, in the same transaction as the total update). See [Idempotency, retry and deduplication](../../../02-core-concepts/06-idempotency-retry-and-deduplication/).
- The updater writes the **absolute total** to the sorted set (`ZADD` with the new total, encoded as the composite of [section 6](01-leaderboard-the-main-line-of-progressive-design.md#6-pressure-equal-scores--total-order-with-a-tie-breaker)), not an increment. Replaying the stream twice then cannot double-count. Out-of-order delivery: partition the change stream by `player_id` so one player's totals arrive in commit order; if that cannot be guaranteed, keep a per-player version next to the board and apply the `ZADD` only when the version is newer (a small Lua script, because plain `ZADD` has no version check; `ZADD GT` works only when totals never decrease).
- At 25,000 transactions/s, benchmark the score database separately. Partitioning by player keeps totals local. Preserve global `event_id` uniqueness with a transactional unique index, or require event IDs to include an immutable player and season so every retry reaches the same shard.
- Replication is asynchronous. On the same connection, `WAIT 1 100` requests acknowledgement of prior writes by one replica within 100 ms. Check the returned count. A shortfall is not a rollback, and even a successful wait does not guarantee which replica will be promoted. On failover, replay from a checkpoint known to be present on the promoted replica, or rebuild. Apply totals and their versions atomically.

- **Rebuild** (invariant 3): read a consistent snapshot of totals, achievement times and versions. Load it in batches and replay changes since the snapshot before switching readers. 50 M entries at ~500k/s pipelined ≈ under 2 minutes. During rebuild, serve the last snapshot with `as_of` marked stale.

Why not write directly to the sorted set from the API? Faster (one hop), but then the sorted set is the truth and a lost primary loses scores; also `ZINCRBY` retries double-count. Acceptable for casual games; this design picks durability first. The general pattern is in [Source of truth and derived view](../../../03-data-and-storage/05-source-of-truth-and-derived-view/README.md).

Failure windows:

| Window | Effect | Bound |
|---|---|---|
| DB committed, updater lagging | Rank not yet updated | Stream lag (target < 1 s, alert at 5 s) |
| Sorted set primary dies | Some recent updates missing on replica | Replay from a checkpoint known to be on the promoted replica, or rebuild |
| Full loss of sorted set | Board unavailable | Rebuild ~2 min; serve snapshot meanwhile |

## 6. Pressure: equal scores → total order with a tie-breaker

Order by **score descending, achievement second ascending, then player ID descending**. Use fixed-width IDs with the same bytewise comparison in the database and sorted set. Reverse sorted-set traversal breaks equal numeric scores by reverse lexicographic member order. Record the achievement second with the accepted total, not when the updater happens to run. A replay must preserve it.

Return one-based ranks. If players 009 and 005 reach the same high score in the same second, 009 ranks first and 005 second. A cursor carries the season, snapshot version and the last composite score **and** ID. Continue strictly after that pair in the same snapshot, or disclose that a live board can move between pages.

The composite encodes the first two fields. Decode the original points for display by dividing by $2^k$ and rounding down:

$$
\text{composite} = \text{score} \times 2^{k} + (T_{max} - t_{reach})
$$

where $t_{reach}$ is the time the player reached this score, in seconds since the season start, and $T_{max} = 2^k - 1$. A month is $\approx 2.6 \times 10^6$ s, so $k = 22$ bits suffices.

Precision: Redis scores are IEEE-754 doubles with 53 bits of exact integers. Score < $2^{31}$ plus 22 bits = 53 bits — it just fits. Larger scores or millisecond tie-breaks do not; then either reduce the score range, maintain a separate ordered index for the entire tied group, or use your own structure with 64- or 128-bit keys. Mentioning this limit is a sign of a careful answer.

Alternative rule: shared rank ("1, 2, 2, 4"). Compute it as `1 + count(score > mine)` with `ZCOUNT lb (mine +inf` on a separate board storing raw scores, which is $O(\log n)$. Choose one rule and keep it in the contract (invariant 4).

## 7. Pressure: monthly seasons → key per season and frozen archives

- Start each season with a separate key, such as `lb:{2026-12}`. No mass reset is needed.
- At season end (UTC 00:00 on the 1st): stop accepting events whose `ended_at` is in the old season after a short grace period (e.g. 10 minutes for in-flight matches), drain accepted changes through the cutoff watermark, then **freeze** (invariant 5): snapshot the board to durable storage (object storage or a table of `(season, rank, player, score)`), then drop the in-memory key after a retention period.
- Late or corrected events after freeze go through an explicit correction job that updates the archive and records an audit entry; it does not silently reorder a published final board.
- Historical boards are served from the archive table (paged by rank), not from memory: 24 seasons × 5 GB in RAM would waste ~120 GB.
- A rolling seven-day board needs expiring contributions, not just a season total. Aggregate raw points from daily partitions, then reapply the tie rule. Never sum timestamp-encoded composite scores.

## 8. Pressure: everyone reads the top 10 → cache the hot key

10,000 reads/s; half are `top(10)` on the same key. Each is cheap, but they all hit one primary shard and one hot key.

- Cache Top-100 for the current season in the Leaderboard API process memory (or a shared cache) with a TTL no larger than the remaining one-second budget after ingestion and replication lag. With concurrent misses coalesced and TTL measured in seconds, the 5,000 reads/s trigger at most about $1/\text{TTL}$ refreshes/s per API instance (5/s at 200 ms).
- Serve `rank(player)` from sorted set **replicas** (read-only) to offload the primary; measure lag and avoid replicas outside the freshness budget.
- Enrich with display names from a profile cache, batched; the leaderboard stores only ids.

See [Cache read path](../../../05-general-design-patterns/01-cache-read-path/README.md) and [Hotspot and cross-shard operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md).

## 9. Pressure: 10× players or many boards → shard the ranking

Trigger: 500 M players (~50 GB) or write rate beyond one primary (> ~100k/s), or thousands of boards (per region, per mode). Many independent boards are easy: shard by board key. One huge board is the hard case.

### Option A: shard by player hash

Each shard holds a sorted set of its players. Updates go to one shard.

- `top(k)`: ask every shard for its top k, merge — scatter-gather of $S \times k$ items. Fine for $k \le 100$ and caching makes it rare.
- `rank(player)`: at a common snapshot, let $a_s$ count players on shard $s$ with a higher composite score **or** an equal composite and a larger ID. Global rank is $1 + \sum_s a_s$. Counting higher scores alone misses same-second ties. Use an index on the complete ordering key or scan the tied group. This costs $S$ calls per read; see [Tail latency and fan-out](../../../02-core-concepts/02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md).

### Option B: shard by score range

Shard 1 holds scores 0–99, shard 2 100–999, and so on, ranges chosen from the score distribution so each shard has similar size.

- `top(k)`: visit shards from highest to lowest until there are enough distinct results.
- `rank(player)`: one-based local rank plus the population of all higher shards. Cached counts give an estimate unless they match the version of the local read.
- Cost: when a player's score crosses a boundary, the update is a move between shards (remove + add, not atomic across shards; use the absolute-total update and versions so a retry converges). Score distribution changes during the season, so ranges must be rebalanced; the top shard can become hot.

```mermaid
flowchart LR
    Q["rank(player p, score 1,350)"] --> S3["shard 1,000–4,999: local rank 2,104"]
    Q --> C["cached counts of higher shards: 5,000+ → 812"]
    S3 --> R["rank = 812 + 2,104 = 2,916"]
    C --> R
```

### Option C: approximate rank for the long tail

Exact rank matters for the top few thousand. For a player at rank 18,432,117, "top 37%" is enough. Keep the exact sorted set only for the top N (e.g. 100,000) and a score histogram (count per score bucket) for everyone; if $H$ players are in higher buckets and $B$ are in this bucket, the rank lies between $H+1$ and $H+B$ at the same snapshot. The interval spans $B-1$ positions regardless of the width in points. This cuts memory and write load dramatically.

Decision: at the stated scale, one primary + replicas. At 10×, score-range sharding for exact top ranks plus histogram-based approximate rank for the tail. Details and the rebalancing algorithm: [optional: Sharded rank computation](optional/optional-sharded-rank-computation.md).

## 10. Failure summary

| Event | User-visible result | Recovery |
|---|---|---|
| Game server retries a result | None (dedup by `event_id`) | — |
| Updater lag | Rank a few seconds behind; `as_of` shows it | Scale updaters; alert on lag |
| Sorted set primary down | Reads from replica; writes buffered in stream | Promote a replica and replay from a checkpoint confirmed on it, or rebuild from the database |
| Sorted set fully lost | Stale snapshot served for ~2 min | Rebuild from DB totals |
| Event DB down | Score API returns 503; game server queues and retries | DB failover; idempotency absorbs retries |
| Season boundary | Brief grace period; final board frozen | Corrections via audited job |

## 11. Where to stop

Complete when: scores come only from game servers with idempotent events, a durable store is the truth, a per-season sorted set is the derived ranking with replicas and a rebuild path, ties are broken by achievement second and player ID, seasons freeze into archives, Top-K is cached, and you can explain both sharding strategies and approximate rank for the next 10×.

Parked: anti-cheat, social-graph friend boards, reward payouts, multi-region writes. See [Parking Lot](PARKING-LOT.md).

Next: close this document and do [Review and Practice](02-leaderboard-review-and-practice.md).
