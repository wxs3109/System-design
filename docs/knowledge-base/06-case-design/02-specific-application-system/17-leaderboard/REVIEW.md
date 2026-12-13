# Leaderboard: case review

## Conclusion

One pressure-driven path from SQL ranking to a durable, cached, per-season sorted set, with sharding as the 10× step. Shard math is optional; anti-cheat, social boards, payouts and multi-region are parked.

```text
README → 01 main line → 02 review and practice → stop
```

## What is kept on the main line

- Server-authoritative score contract with `event_id`.
- Estimates showing one in-memory node is enough at the stated scale.
- Why SQL rank-of-user is O(n); sorted set operations.
- Event DB as truth, CDC updater writing absolute totals, replica and rebuild.
- Composite tie-breaker and its 53-bit limit.
- Season keys, grace, freeze and archive.
- Top-K cache and replicas for rank reads.
- Hash vs score-range sharding and approximate rank.

## What is isolated

- [optional: Sharded rank computation](optional/optional-sharded-rank-computation.md).

## Consistency check of numbers

- 25 M × 10 = 250 M results/day ≈ 2,900/s average, ≈ 25k/s peak.
- 25 M × 4 = 100 M reads/day ≈ 1,200/s average, ≈ 10k/s peak.
- 50 M × 100 B ≈ 5 GB per season board; 24 archived seasons kept outside memory.
- Composite: score < 2^31 plus 22 bits of time = 53 bits.

## Completion judgment

A learner who can redo the estimates, trace a result to a rank including retries, encode ties, close a season and compute rank under sharding has finished.
