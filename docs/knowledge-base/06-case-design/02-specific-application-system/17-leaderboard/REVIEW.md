# Leaderboard: case review

## Design question

Can you reproduce every rank from durable results, including ties and replayed events?

[Scope](README.md) · [Worked design](01-leaderboard-the-main-line-of-progressive-design.md) · [Practice](02-leaderboard-review-and-practice.md)

## What is kept on the main line

- Server-authoritative score contract with `event_id`.
- Estimate one node’s memory needs and benchmark the read/write mix.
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
- Composite: $0 \le s < 2^{31}$ plus 22 bits of time = 53 bits.

## Completion judgment

A learner who can redo the estimates, trace a result to a rank including retries, encode ties, close a season and compute rank under sharding has finished.
