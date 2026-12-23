# Metrics Monitoring: Review and Practice

Read the [design walkthrough](01-metrics-monitoring-progressive-design-mainline.md), then close it and answer from memory.

**Answer checklist:** name the pressure, explain why the design fails, propose the smallest change, state its guarantee and identify its cost or limit.

## 1. A 45-minute interview walkthrough

| Minute | What to do | What to say (key points) |
|---|---|---|
| 0–5 | Clarify | Who writes and reads; pull and push; scale (10M samples/s, 200M active series, 1,000 tenants); retention 15 d raw / 13 mo rollups; alert freshness 30 s; loss tolerance measurable, not zero; one region |
| 5–10 | Data model and API | Series = tenant + name + labels; sample = (ts, float); counters cumulative; write / query_range / rules; meaning of `ACK` |
| 10–15 | Estimates | Head memory ~3 TB with RF3 → ~60 ingesters; raw ~1.3 TB/day; rollup ~0.6 TB/day; a 30-day panel = 1.7B raw samples → must use rollups |
| 15–20 | Minimal design | Scraper + TSDB: head + WAL + 2 h blocks; explain why it fails at our scale |
| 20–30 | Write path | Distributor, hash ring by series, RF3 quorum 2, WAL, flush to object storage, compactor dedup; agent buffering and idempotent retries |
| 30–35 | Cardinality and tenants | Per-tenant rate and series limits, reject new series only, shuffle sharding |
| 35–40 | Read path | Query frontend split + cache, store gateway, downsampling with sum/count and histogram buckets, partial flag, recording rules |
| 40–45 | Alerting and self-monitoring | Separate evaluator, state machine with `for`, alert manager group/dedup/silence, duplicates over misses, watchdog + external dead-man receiver |
| Remaining | Follow-ups | Pick the interviewer's direction; offer the [Parking Lot](PARKING-LOT.md) items as "next if needed" |

Do not draw the final architecture at minute 5; draw the single node, then let each pressure add one box.

## 2. Likely follow-up questions with model answers

**Q: Pull or push?**
Pull for long-lived services: liveness for free (`up`), central control of rate, targets need no knowledge of the backend. Push for short-lived batch jobs, serverless, edge devices behind NAT, and cross-network boundaries. The backend accepts writes either way; a scraping agent is just a pusher to the central store. The real decision is where the agent runs, not a religious choice.

**Q: Why is cardinality more dangerous than sample rate?**
Each active series costs ~5 KB of memory and index regardless of how often it is sampled, and series churn (pods restarting with new `pod` labels) creates new index entries continuously. Doubling sample rate costs CPU and disk linearly; one unbounded label can multiply series by millions in one deploy and OOM every ingester.

**Q: An ingester dies. What is lost?**
Nothing acknowledged, because each sample was in the WAL of 2 of 3 replicas. The restarted ingester replays its WAL; samples it missed while down are not back-filled from peers, so queries keep merging replicas (read from at least 2) until that range is flushed and compacted. Loss needs two replicas of the same range to lose their WALs before the 2 h block is uploaded, which is the declared envelope.

**Q: How do you compute p99 latency over 30 days?**
From histogram bucket counters: sum the rate of each bucket over the range and interpolate the quantile. Never average per-instance p99s; quantiles do not compose. Keep reset-aware increases for each compatible histogram bucket, not sums of cumulative counter values.

**Q: Two alert manager replicas — how do you avoid double paging?**
Group and dedup by fingerprint, gossip a notification log, and stagger replicas so the first one sends and the others see it in the log. During a partition, prefer duplicate pages over missed alerts. Actual delivery still depends on a reachable receiver. Use a stable key if the receiver supports deduplication.

**Q: How do you know the monitoring system is down?**
An always-firing watchdog alert flows end to end to an external receiver that pages when it stops; plus an independent small meta-monitoring stack and a synthetic write-then-read probe.

**Q: A tenant needs 50M series.**
Raise their limit deliberately, size their shuffle shard larger, consider recording rules or aggregation at the agent to drop unneeded labels, and charge for it. The limit is a contract, not a bug.

**Q: Why not just use a general columnar database or Kafka + OLAP?**
Possible for analytics-shaped metrics, and some systems do it. The specialized TSDB wins on per-series compression (~1.5 B/sample), cheap recent-window queries and the in-memory head. A log in front buys replay and multiple consumers at the cost of another large cluster. Pick by whether you need those consumers.

**Q: Two agents scrape the same targets for HA. Why don't you double-count?**
Their timestamps differ, so per-sample dedup does not help. The distributor elects one replica per tenant/cluster label and drops the other until the elected one goes silent for a timeout (HA tracker), then fails over; a short overlap at failover is tolerated.

**Q: Late or out-of-order samples?**
Accept within a bounded window per series (or reject outside the head range); a duplicate (same ts, same value) is a no-op; a conflicting value for the same ts is rejected. Agents' buffered data after an outage must fall within the window, which bounds how long the buffer is useful.

## 3. Common mistakes

- Starting with Kafka, Flink and three databases before showing why one TSDB fails.
- Sharding by tenant or by metric name and creating hot shards.
- Storing labels per sample in a row-per-sample relational table; estimates explode immediately.
- Promising zero loss for metrics; the honest answer is a measured loss envelope.
- Averaging percentiles in rollups.
- Running alert evaluation through the same query path as dashboards.
- Forgetting the monitoring system's own failure ("who watches the watcher").
- Ignoring that missing data makes threshold alerts silently stop.

## 4. Variations

| Variation | What changes |
|---|---|
| Single company, ~100 services | One HA pair of TSDBs with remote storage; no ring needed. Say so and stop early |
| IoT, 1B devices reporting every minute | Huge series count, low rate per series; device ID must not be a label on the hot store; aggregate at ingest; push only |
| Business metrics with exact counts (billing) | Not this system; use an event log + ledger |
| Global multi-region view | Region-local ingest; global query federation or a global rollup store; see the [Parking Lot](PARKING-LOT.md) |
| Logs or traces | Different storage (inverted text index, columnar spans); share only labels for correlation |

## 5. Self-check questions

1. Write the formula for head memory and identify the dominant term.
2. What exactly does `ACK` promise, and to how many replicas?
3. Why is the series hash the shard key, and what is the cost for single-tenant queries?
4. Name three per-tenant limits and where each is enforced.
5. Why does rejecting **new** series protect the tenant better than dropping all their samples?
6. What do rollups store, and why `sum` and `count` rather than `avg`?
7. When is a query result marked partial?
8. Derive the 30-second alert latency budget.
9. Explain the alert state machine and what `for` buys.
10. Explain the dead-man switch and what must be independent about it.
11. Give two signals that would make you reopen a [Parking Lot](PARKING-LOT.md) item.

Passing standard: you can derive the architecture with the pressure behind each box, defend one rejected alternative per step, and state the loss and duplication envelopes honestly.
