# Ticket Booking: Review and Practice

Read the [Progressive Design Mainline](01-ticket-booking-progressive-design-mainline.md), close it, and work for 45–60 minutes.

1. Identify the pressure or failure.
2. Explain why the current design fails.
3. Choose the smallest change that addresses it.
4. State the guarantee and its cost.
5. Name a measurement or test that could disprove the guarantee.

## 1. A 45-minute interview walkthrough

| Minute | What to do | Key points to say |
|---|---|---|
| 0–5 | Clarify | Reserved and GA seating; holds with TTL; payment external; hot on-sale: 2M users, 50k seats; zero double sales; out: pricing, resale |
| 5–10 | Estimates | ~20k orders can succeed of 2M; 1M read QPS; 100k/s uncontrolled holds; shard sustains a few thousand writes/s; admit ~2,000/min |
| 10–15 | Model and API | Seat state `AVAILABLE/HELD/SOLD`, holds, orders; Hold/CreateOrder/Pay with idempotency keys |
| 15–20 | Minimal design and double sale | Read-then-write race; conditional update fixes it; multi-seat all-or-nothing |
| 20–27 | Holds | TTL, sweeper + lazy takeover, hold → order conversion condition |
| 27–35 | Payment | State machine, authorize/capture, idempotency key = order_id:attempt_n, unknown → query, paid-after-expiry → re-acquire or refund, outbox, reconciliation |
| 35–40 | Hot on-sale | Read model + CDN; waiting room with admission tokens; fail-closed; bots |
| 40–45 | Failures and trade-offs | Inventory failover, provider slow, webhook lost; validation signals |

## 2. Follow-up questions with model answers

**Q: Payment succeeded but the hold expired. What now?**
Try to re-acquire the same seats with a conditional update. Only confirm after securing all of them and verifying capture. If someone else holds or bought them, refund automatically (or void the authorization) and tell the buyer. Never sell the seat twice. Extending the hold while payment is in flight makes this rare.

**Q: Why not use Redis locks for seats?**
Because the database must still decide; a lock that expires during a pause lets two writers in, and only a conditional write (fencing) stops it. If you need the conditional write anyway, the lock is redundant. Redis can still be used for the read model and for GA counters with careful durability, but not as the only truth.

**Q: The payment call timed out. Do you retry?**
Not blindly. The order goes to `PaymentUnknown`; we query the provider by the attempt's idempotency key. Retrying with the same key is safe only because the provider deduplicates it; a new key would risk a double charge. Only after the attempt is confirmed declined may the buyer start a new attempt with a new key (`order_id:attempt_n+1`); the old key would just replay the decline.

**Q: Where is the per-account limit enforced, if orders are sharded?**
In one place that sees all of a user's purchases for the event: orders sharded by `user_id`, or a `(event_id, user_id)` counter row in the event's inventory shard updated in the hold transaction. A check spread over shards is racy.

**Q: How do you make the waiting room fair?**
Publish the policy (randomized among those present at T+0, then FIFO for latecomers is common), assign positions server-side, bind tokens to accounts, log admissions, and do not let refresh or multiple tabs improve position.

**Q: How do you handle 1M QPS on seat availability?**
CDN for static content, an in-memory bitmap read model fed by inventory change events, tolerate seconds of staleness, and let the conditional update be the final check.

**Q: Why not scale the database horizontally for the hot event?**
Splitting one event's seats across shards breaks single-transaction multi-seat holds and the contention is on the same rows anyway. Capacity of one shard is enough if admission is controlled.

**Q: How do you prevent one user from buying 500 tickets?**
Server-side purchase limits per account and per payment instrument, a single queue position per account, bot detection at queue entry; accept that it is a continuing arms race.

**Q: What happens if the inventory DB fails over?**
Synchronous replica so no confirmed hold is lost; during failover holds return `RETRY_LATER` (fail-closed) and the waiting room pauses admission.

**Q: What would you monitor?**
Double-sale detector (must be zero), captured-without-outcome (must be zero), hold P99, expiry-to-available lag, admission rate versus error rate, payment unknown backlog.

## 3. Common mistakes

- Read-then-write without a condition.
- Charging before the seat is safely held or confirmed, then "fixing" by refunding at scale.
- Retrying payment with a new key on timeout.
- Holds without TTL, or TTL enforced only by a cron job.
- Serving seat maps from the inventory database.
- Letting 2M users hit the booking API at T+0 and relying on autoscaling.
- Treating a distributed lock as the source of truth.
- Forgetting reconciliation with the provider.

## 4. Variations

| Variation | What changes |
|---|---|
| Hotel / flight booking | Inventory by date and class, overbooking allowed by policy, external GDS inventory; holds shorter or absent |
| Restaurant reservations | Low contention, no waiting room; focus on no-shows |
| Flash sale of physical goods | GA-like counter, bucketed inventory, oversell bounded by reconciliation and backorders |
| Lottery instead of queue | Registration window, random draw, no T+0 spike at checkout |
| Movie theatre | Many small events; sharding easy; seat selection UX dominates |

## 5. Self-check questions

1. Write the conditional update for a three-seat hold and its success condition.
2. List the seat states and allowed transitions.
3. Why does a lazy takeover plus a sweeper beat either alone?
4. Draw the order state machine including the unknown state.
5. Which value is the payment idempotency key, why, and when may a new one be used?
6. What is the outcome when payment succeeds after the seats were resold?
7. Compute how long the queue takes to sell out the show.
8. Where are bots stopped, and why there?
9. What does the system return when inventory is uncertain?
10. Name two metrics that must always be zero.

Passing standard: derive the design from a seat table, keep zero double sales through every failure window, and explain why the waiting room, not the database, absorbs the spike.
