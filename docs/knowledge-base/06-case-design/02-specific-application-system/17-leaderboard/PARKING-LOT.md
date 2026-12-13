# Leaderboard: Parking Lot

Not required to finish the case. Reopen a topic only when its condition holds.

## 1. Anti-cheat

Reopen when: server-authoritative scores are not enough (bots, collusion, exploited game logic). Needs behavioural signals, delayed publication or quarantine, and appeal flows.

## 2. Friend leaderboards at social-graph scale

Reopen when: friend boards become the main view and users have thousands of friends. Consider precomputed per-user boards (fan-out on write) for heavy viewers; see [News Feed](../03-news-feed/) for the trade-off.

## 3. Rewards and payouts

Reopen when: final ranks grant money or items. The frozen board becomes an input to a ledger with idempotent, auditable payouts; see [Payment Processing](../09-payment-processing/).

## 4. Multi-region writes

Reopen when: players in several regions must see a single global board with sub-second freshness. Needs a single ranking region with regional ingestion, or per-region boards merged periodically.

## 5. Live push to viewers

Reopen when: spectators must see rank changes without polling. Add pub/sub of Top-K diffs to connection gateways.

## Reopening rule

A topic enters the main line only if it changes the architecture, an invariant, dominant capacity or failure semantics, and you can name what breaks without it.
