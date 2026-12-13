# Leaderboard: the main line of progressive design

This is the only must-read knowledge line. Each step answers:

> Pressure or failure → Why the current design fails → Minimal new mechanism → Guarantee obtained → Cost and boundary

Assumptions are fixed in the [README](README.md#acceptable-nfr-design-assumptions).

## 1. Fix the contract

```text
POST /internal/v1/scores        (game server only, mTLS)
  { event_id, player_id, season_id, points, ended_at } → 202 Accepted | 409 Duplicate (treated as success)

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
| Write peak | 25 M × 10 / 86,400 × ~9 | ≈ 25,000/s | Too many for `ORDER BY` recomputation, easy for one in-memory sorted set |
| Read peak | 25 M × 4 / 86,400 × ~9 | ≈ 10,000/s | Top-K is one hot key; cache it |
| Board memory | 50 M × ~100 B (member id + score + skip-list/hash overhead) | ≈ 5 GB | Fits in one node's memory → no sharding yet |
| Single-node ops | Redis-class sorted set ~100k+ simple ops/s on one core | ≥ 35k/s needed | One primary is enough with ~3× headroom |
| Event log | 250 M/day × ~100 B | ≈ 25 GB/day, ~750 GB/season | Durable log/DB, partitioned by season and player |
| Rank query | $O(\log n)$ on 50 M | ~26 levels | Sub-millisecond in memory |

The decision: one in-memory sorted set per season is enough for the stated scale; sharding is introduced only as the scale pressure in section 9.

## 3. Minimal system: relational table

```sql
-- score table: (season_id, player_id) PK, score
UPDATE player_score SET score = score + :points WHERE season_id = :s AND player_id = :p;
SELECT player_id, score FROM player_score WHERE season_id = :s ORDER BY score DESC LIMIT 10;
SELECT COUNT(*) + 1 FROM player_score WHERE season_id = :s AND score > :my_score;
```

With an index on `(season_id, score DESC)`, Top-10 is cheap. The problem is rank-of-user: `COUNT(*)` of everyone above me scans up to 50 M index entries — hundreds of milliseconds to seconds, at 5,000 such reads/s. Caching rank does not help because every update shifts many ranks. B-tree indexes do not keep subtree counts, so a database cannot answer "position of this entry" in $O(\log n)$.

Good enough for small games (< 1 M players) or for a nightly batch rank. Not for real-time ranks of 50 M players.

## 4. Pressure: rank-of-user must be O(log n) → in-memory sorted set

### Minimal mechanism

A sorted set keeps members ordered by score with an index from member to score. Redis implements it as a skip list plus a hash table; the skip list stores span counts per level, which makes rank queries logarithmic.

| Operation | Redis command | Complexity |
|---|---|---|
| Add points | `ZINCRBY lb:{season} points player` | $O(\log n)$ |
| Top-K | `ZREVRANGE lb:{season} 0 k-1 WITHSCORES` | $O(\log n + k)$ |
| Rank of player | `ZREVRANK lb:{season} player` | $O(\log n)$ |
| Neighbors | `ZREVRANGE lb:{season} max(0, rank-5) rank+5` (clamp: a negative start index counts from the end) | $O(\log n + 10)$ |
| Score | `ZSCORE` | $O(1)$ |

Alternatives: a balanced order-statistic tree in your own service (same complexity, more code), or a bucketed count array by score (fast when the score range is small, e.g. 0–10,000: rank = sum of counts of higher buckets, using a Fenwick tree for $O(\log S)$). Redis is the standard interview example; name it as an example, not a requirement.

Guarantee: updates and rank queries in sub-millisecond time. Cost: the board lives in memory; a crash loses it unless something else is the truth.

## 5. Pressure: the memory store crashes → event log as truth, board as derived view

```mermaid
sequenceDiagram
    participant GS as Game server
    participant API as Score API
    participant DB as Event log / score DB
    participant U as Score updater
    participant Z as Sorted set
    GS->>API: result(event_id, player, points)
    API->>DB: insert event if event_id new; add points to player_score (one transaction)
    DB-->>API: committed
    API-->>GS: 202 Accepted
    DB-->>U: change stream (CDC)
    U->>Z: ZADD lb:{season} player new_total
    Note over U,Z: p99 < 1 s end to end
```

- The **durable store** holds the events and per-player totals (invariant 2 via a unique constraint on `event_id`, in the same transaction as the total update). See [Idempotency, retry and deduplication](../../../02-core-concepts/06-idempotency-retry-and-deduplication/).
- The updater writes the **absolute total** to the sorted set (`ZADD` with the new total, encoded as the composite of section 6), not an increment. Replaying the stream twice then cannot double-count. Out-of-order delivery: partition the change stream by `player_id` so one player's totals arrive in commit order; if that cannot be guaranteed, keep a per-player version next to the board and apply the `ZADD` only when the version is newer (a small Lua script, because plain `ZADD` has no version check; `ZADD GT` works only when totals never decrease).
- The score DB at 25,000 transactions/s peak is the real write bottleneck, not the sorted set: partition the events and totals tables by `player_id` (each transaction touches one player), or batch per player in the API.
- The sorted set has a replica; on primary loss, promote the replica. Redis replication is asynchronous, so the replica may miss the last updates; the updater must therefore commit its stream offset only after the write is replicated (`WAIT 1`) or rewind to a checkpoint older than the failover and re-apply (safe, because the writes are absolute totals).
- **Rebuild** (invariant 3): read all totals for the season from the DB and `ZADD` in batches. 50 M entries at ~500k/s pipelined ≈ under 2 minutes. During rebuild, serve the last snapshot with `as_of` marked stale.

Why not write directly to the sorted set from the API? Faster (one hop), but then the sorted set is the truth and a lost primary loses scores; also `ZINCRBY` retries double-count. Acceptable for casual games; this design picks durability first. The general pattern is in [Source of truth and derived view](../../../03-data-and-storage/05-source-of-truth-and-derived-view/README.md).

Failure windows:

| Window | Effect | Bound |
|---|---|---|
| DB committed, updater lagging | Rank not yet updated | Stream lag (target < 1 s, alert at 5 s) |
| Sorted set primary dies | Some recent updates missing on replica | Re-applied from stream position |
| Full loss of sorted set | Board unavailable | Rebuild ~2 min; serve snapshot meanwhile |

## 6. Pressure: equal scores → total order with a tie-breaker

Many players share a score (integers, popular point values). Sorted sets order equal scores lexicographically by member id, which is arbitrary and unfair. Product rule (declare it): **earlier achiever ranks higher**.

Composite score in one number:

$$
\text{composite} = \text{score} \times 2^{k} + (T_{max} - t_{reach})
$$

where $t_{reach}$ is the time the player reached this score, in seconds since the season start, and $T_{max} = 2^k - 1$. A month is $\approx 2.6 \times 10^6$ s, so $k = 22$ bits suffices.

Precision: Redis scores are IEEE-754 doubles with 53 bits of exact integers. Score < $2^{31}$ plus 22 bits = 53 bits — it just fits. Larger scores or millisecond tie-breaks do not; then either reduce the score range, use the score alone in the sorted set and break ties in a second step for the displayed window, or use your own structure with 64- or 128-bit keys. Mentioning this limit is a sign of a careful answer.

Alternative rule: shared rank ("1, 2, 2, 4"). Compute it as `1 + count(score > mine)` with `ZCOUNT lb (mine +inf`, which is $O(\log n)$. Choose one rule and keep it in the contract (invariant 4).

## 7. Pressure: monthly seasons → key per season and frozen archives

- One sorted set per season: `lb:{2026-12}`. New season = new empty key; no mass reset that blocks the server.
- At season end (UTC 00:00 on the 1st): stop accepting events whose `ended_at` is in the old season after a short grace period (e.g. 10 minutes for in-flight matches), then **freeze** (invariant 5): snapshot the board to durable storage (object storage or a table of `(season, rank, player, score)`), then drop the in-memory key after a retention period.
- Late or corrected events after freeze go through an explicit correction job that updates the archive and records an audit entry; it does not silently reorder a published final board.
- Historical boards are served from the archive table (paged by rank), not from memory: 24 seasons × 5 GB in RAM would waste ~120 GB.
- Rolling windows ("last 7 days") are a different problem: you cannot subtract old points from a sorted set cheaply without per-day boards. Keep one board per day and compute the 7-day union with `ZUNIONSTORE` periodically, or accept a batch job. Say this rather than claiming it is free.

## 8. Pressure: everyone reads the top 10 → cache the hot key

10,000 reads/s; half are `top(10)` on the same key. Each is cheap, but they all hit one primary shard and one hot key.

- Cache Top-100 for the current season in the Leaderboard API process memory (or a shared cache) with a 1-second TTL, matching the freshness target. 5,000 reads/s become ~1 read/s per API instance.
- Serve `rank(player)` from sorted set **replicas** (read-only) to offload the primary; replica lag is milliseconds, inside the freshness budget.
- Enrich with display names from a profile cache, batched; the leaderboard stores only ids.

See [Cache read path](../../../05-general-design-patterns/01-cache-read-path/README.md) and [Hotspot and cross-shard operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md).

## 9. Pressure: 10× players or many boards → shard the ranking

Trigger: 500 M players (~50 GB) or write rate beyond one primary (> ~100k/s), or thousands of boards (per region, per mode). Many independent boards are easy: shard by board key. One huge board is the hard case.

### Option A: shard by player hash

Each shard holds a sorted set of its players. Updates go to one shard.

- `top(k)`: ask every shard for its top k, merge — scatter-gather of $S \times k$ items. Fine for $k \le 100$ and caching makes it rare.
- `rank(player)`: rank = sum over shards of `ZCOUNT(score > mine)` — a scatter-gather on every rank query, $S$ calls per read. Tail latency grows with shard count; see [Tail latency and fan-out](../../../02-core-concepts/02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md).

### Option B: shard by score range

Shard 1 holds scores 0–99, shard 2 100–999, and so on, ranges chosen from the score distribution so each shard has similar size.

- `top(k)`: only the highest shard (usually).
- `rank(player)`: local rank + total count of all higher shards (each shard's count is cached and refreshed every second).
- Cost: when a player's score crosses a boundary, the update is a move between shards (remove + add, not atomic across shards; use the absolute-total update and versions so a retry converges). Score distribution changes during the season, so ranges must be rebalanced; the top shard can become hot.

```mermaid
flowchart LR
    Q["rank(player p, score 1,350)"] --> S3["shard 1,000–4,999: local rank 2,104"]
    Q --> C["cached counts of higher shards: 5,000+ → 812"]
    S3 --> R["rank = 812 + 2,104 = 2,916"]
    C --> R
```

### Option C: approximate rank for the long tail

Exact rank matters for the top few thousand. For a player at rank 18,432,117, "top 37%" is enough. Keep the exact sorted set only for the top N (e.g. 100,000) and a score histogram (count per score bucket) for everyone; rank ≈ count of players in higher buckets, error bounded by bucket width. This cuts memory and write load dramatically.

Decision: at the stated scale, one primary + replicas. At 10×, score-range sharding for exact top ranks plus histogram-based approximate rank for the tail. Details and the rebalancing algorithm: [optional: Sharded rank computation](optional/optional-sharded-rank-computation.md).

## 10. Failure summary

| Event | User-visible result | Recovery |
|---|---|---|
| Game server retries a result | None (dedup by `event_id`) | — |
| Updater lag | Rank a few seconds behind; `as_of` shows it | Scale updaters; alert on lag |
| Sorted set primary down | Reads from replica; writes buffered in stream | Promote replica, re-apply stream |
| Sorted set fully lost | Stale snapshot served for ~2 min | Rebuild from DB totals |
| Event DB down | Score API returns 503; game server queues and retries | DB failover; idempotency absorbs retries |
| Season boundary | Brief grace period; final board frozen | Corrections via audited job |

## 11. Where to stop

Complete when: scores come only from game servers with idempotent events, a durable store is the truth, a per-season sorted set is the derived ranking with replicas and a rebuild path, ties are broken by a declared composite score within double precision, seasons freeze into archives, Top-K is cached, and you can explain both sharding strategies and approximate rank for the next 10×.

Parked: anti-cheat, social-graph friend boards, reward payouts, multi-region writes. See [Parking Lot](PARKING-LOT.md).

Next: close this document and do [Review and Practice](02-leaderboard-review-and-practice.md).
