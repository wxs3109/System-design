# Design a Real-time Game Leaderboard

This case trains how to keep a ranking of tens of millions of players fresh within a second and answer two different questions quickly: "who is in the top 10?" and "what is my rank?". It starts from a SQL `ORDER BY`, moves to an in-memory sorted set, then handles durability, ties, seasons, hot reads and, only when the numbers require it, sharding the ranking.

The default learning path has three documents:

1. This article: scope, assumptions, architecture map and completion criteria.
2. [Progressive Design Mainline](01-leaderboard-the-main-line-of-progressive-design.md): from a database query to a durable, sharded, real-time ranking.
3. [Review and Practice](02-leaderboard-review-and-practice.md): a 45-minute interview walkthrough, follow-ups, mistakes, variations and self-check.

Deep dive on demand: [Sharded rank computation](optional/optional-sharded-rank-computation.md). Anti-cheat, friend leaderboards at social-graph scale and rewards payout stay in the [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#functional-boundaries); [Service targets](#acceptable-nfr-design-assumptions) |
| Estimation | [Peak operations and board memory](01-leaderboard-the-main-line-of-progressive-design.md#2-estimates-that-change-decisions) |
| API and Data Model | [API](01-leaderboard-the-main-line-of-progressive-design.md#1-fix-the-contract); [Core model](#core-model) |
| High-Level Architecture | [Score events and ranking](#target-architecture-map) |
| Deep Dive | [Sorted sets](01-leaderboard-the-main-line-of-progressive-design.md#4-pressure-rank-of-user-must-be-olog-n--in-memory-sorted-set); [Tie-breaking](01-leaderboard-the-main-line-of-progressive-design.md#6-pressure-equal-scores--total-order-with-a-tie-breaker) |
| Trade-offs and Extensions | [Sharded ranks](01-leaderboard-the-main-line-of-progressive-design.md#9-pressure-10-players-or-many-boards--shard-the-ranking); [Variations](02-leaderboard-review-and-practice.md#4-variations) |

## Case portrait

| Dimension | Focus |
|---|---|
| Primary Archetype | Realtime ranking over a derived read model |
| Core invariants | A player's leaderboard score equals the aggregate of their accepted, de-duplicated match results for the season; the ranking order is total and deterministic (ties broken by a declared rule); a rebuilt leaderboard equals the live one |
| Quality attribute priority | Freshness (≤ 1 s) → Read latency → Correctness of score → Availability |
| Traffic / Data Shape | 25 M DAU, write peak ~25k score updates/s, read peak ~10k/s; one hot "global" key read by everyone; Top-K reads and rank-of-user reads |
| Failure strategy | Score events are durable before acknowledgement; the in-memory ranking is a rebuildable cache; during rebuild serve the last snapshot marked stale |
| Security boundary | Scores come only from the trusted game server, never from the client; per-player rate limits; suspicious scores quarantined before ranking |
| Key patterns | Sorted set (skip list), composite score for ties, event log as source of truth, idempotent score events, read cache for Top-K, score-range sharding, approximate rank |

## Functional boundaries

Core functions:

- Record a match result for a player (game server → leaderboard).
- `top(k)` for the current season, k ≤ 100.
- `rank(player)`: the player's rank and score, plus 5 players above and below.
- Monthly seasons: a new empty board starts on the 1st (UTC); previous boards stay readable.
- Updates visible in the leaderboard within 1 second.

Out of scope:

- Game matchmaking, anti-cheat detection, reward distribution.
- Friend leaderboards (discussed as a variation).
- Rich player profiles (fetched from a profile service by id).

## Acceptable NFR (design assumptions)

| Item | Assumption |
|---|---|
| Players | 25 M DAU, 50 M players active per season |
| Score updates | 10 matches/player/day → 250 M/day ≈ 2,900/s average, **~25,000/s peak** (tournament evenings, ×8–10) |
| Reads | Each DAU opens the board ~4 times → 100 M/day ≈ 1,200/s average, **~10,000/s peak**; half Top-K, half rank-of-user |
| Freshness | p99 ≤ 1 s from match end to visible rank |
| Latency | `top(10)` p99 < 20 ms; `rank(player)` p99 < 50 ms |
| Board size | 50 M members × ~100 B in a sorted set ≈ 5 GB memory |
| Score | Non-negative integer, sum of match points, < $2^{31}$ (so the tie-break composite fits a double, [section 6](01-leaderboard-the-main-line-of-progressive-design.md#6-pressure-equal-scores--total-order-with-a-tie-breaker)) |
| Seasons | Monthly; history retained 2 years (24 boards, archived) |

These numbers drive the main line; they are not a product SLA.

## Core model

| Concept | Meaning |
|---|---|
| Match result event | `(event_id, player_id, season_id, points, ended_at)`, produced by the game server; the source of truth |
| Player score | Aggregate of points per player per season |
| Board | Ordered structure `season_id → [(player_id, composite_score)]` |
| Composite score | Score and achievement second packed into one number; break remaining ties by descending fixed-width player ID |
| Snapshot | Persisted copy of the board for rebuild and season archive |

## Target architecture map

```mermaid
flowchart TD
    GS[Game server] -->|match result| API[Score API]
    API --> Log[(Event log / score DB)]
    Log --> Upd[Score updater]
    Upd --> ZS[(Sorted set store, primary + replica)]
    Client --> LBAPI[Leaderboard API]
    LBAPI --> TopCache[(Top-K cache, bounded TTL)]
    LBAPI --> ZS
    LBAPI --> Profile[Profile service]
    ZS --> Snap[(Snapshots / season archive)]
```

What justifies each part of the design?

| Pressure | Mechanism |
|---|---|
| Counting rows to find one rank is linear | Use a sorted set with span counts |
| Memory store crash loses the board | event log as truth, rebuildable board, replica |
| Duplicate or replayed results | idempotent event ids |
| Equal scores | Composite score, then player ID |
| Monthly seasons | one key per season |
| Everyone reads top 10 | Cache Top-K within the remaining freshness budget |
| 10× players or many boards | shard; rank needs counts across shards |

## Core invariants

1. Only the game server can submit scores; the client never sends a score.
2. Each `event_id` changes a player's score at most once.
3. The board for a season can be rebuilt from the event log and must equal the live board.
4. The order is total: for equal scores prefer the earlier achievement second, then the larger fixed-width player ID, and the same input always yields the same ranks.
5. A finished season's board is frozen; late events go to an explicit correction path, not silently into the closed board.

## Core topics

- Why rank-of-user is expensive in a relational database.
- Sorted set operations and their complexity.
- Source of truth vs derived ranking; durability and rebuild.
- Idempotent score updates.
- Tie-breaking with a composite score and numeric precision.
- Seasons, archival and resets.
- Hot key Top-K reads and caching.
- Sharding the ranking: by score range vs by player hash, and approximate rank.

## Completion criteria

Without the documents, you can:

- Show why the board fits in one in-memory node and when it stops fitting.
- Trace a match result to a visible rank, including duplicates.
- Encode a composite score and explain the precision limit.
- Explain season rollover and what happens to late events.
- Compute rank across shards for both sharding strategies.
- State failure windows and the stopping point.

## Links

- [Source of truth and derived view](../../../03-data-and-storage/05-source-of-truth-and-derived-view/README.md)
- [Distributed cache](../../../04-Infrastructure-Components/04-distributed-cache/README.md)
- [Idempotency, retry and deduplication](../../../02-core-concepts/06-idempotency-retry-and-deduplication/)
- [Hotspot and cross-shard operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md)
- [Batch and streaming data pipeline](../../../05-general-design-patterns/07-batch-and-streaming-data-pipeline/README.md)

## Further practice

[sharded rank computation](optional/optional-sharded-rank-computation.md). See also the [case review](REVIEW.md) and [deferred design questions](PARKING-LOT.md).
