# Notification System: review and practice

Read the [Progressive design](01-notification-system-the-main-line-of-progressive-design.md) first, then close it and practice.

## 1. A 45-minute interview walkthrough

| Minute | What to do | What to say |
|---|---|---|
| 0–5 | Clarify | Callers are internal services; channels email, SMS, push, in-app; three priority classes; success = provider hand-off, not device receipt; at-least-once with dedup; opt-out must be honored at send time |
| 5–10 | Estimate | 10 B tasks/day, 115 k/s average, 500 k/s peak; at least 1.5 M task writes/s at peak; 90 TB status for 30 days; SMS cost dominates; providers are the bottleneck |
| 10–15 | API and model | `POST` with idempotency key → `202`; request → tasks (user × channel; push adds one send record per device); status enum and what each proves |
| 15–22 | Minimal design → queue | Synchronous send fails; accept-then-queue; outbox for the dual write |
| 22–30 | Isolation and fan-out | Priority queues and pools from the intake on, reserved provider share; staged chunked fan-out with deterministic task IDs; campaign pacing |
| 30–38 | Failures | Provider 429 and outage: token bucket, backoff with jitter, breaker, failover, delay queue, expiry, DLQ; duplicates from timeouts |
| 38–42 | Consent and status | Dispatch-time re-check, 60 s invalidation; receipts, monotonic status |
| 42–45 | Wrap up | Trade-offs, metrics, what you would do next (multi-region, inbox) |

Draw the final diagram by minute 30 at the latest; deep dives follow the interviewer.

## 2. Follow-up questions with model answers

**How do you stop a marketing campaign from delaying OTP codes?**
Separate intake queues, fan-out and dispatch pools, and a reserved provider-capacity share per priority; optionally a separate provider account for OTP. One queue with a priority field still shares partitions and consumer lag.

**Can you guarantee exactly-once delivery?**
No. A provider timeout is ambiguous. We guarantee one recorded successful hand-off per task (per device for push) via deterministic task IDs and a CAS lease, pass the task ID to providers that support idempotency, and choose per category whether to retry after ambiguity.

**A user unsubscribes during a 20 M campaign. What happens?**
Invalidate cached preferences on change. Recheck before each send and refresh or defer if the authoritative snapshot may be 60 s old. Do not restart the freshness clock on a delayed fill. Tasks already handed off cannot be recalled.

**The SMS provider is down. Walk me through it.**
Timeouts and 5xx trip the breaker; `critical` fails over to provider B; `bulk` goes to the delay queue with backoff; expired tasks become `EXPIRED`; after recovery, the delay queue drains at a limited rate and the DLQ is replayed after review.

**How do you schedule a notification for 9 a.m. in each user's time zone?**
Fan out at planning time into per-time-zone buckets, each a scheduled job for its local 9 a.m.; quiet hours handled the same way. Do not create 20 M individual timers.

**How do you know APNs tokens are still valid?**
APNs/FCM return an error for an unregistered token in the send response. The dispatcher marks that device's send as failed and removes the token from the contact store; the user's other devices still get theirs. Sending to dead tokens wastes quota.

**Where does the status store sit and what if it is down?**
The reporting view can lag: dispatch continues and queries are stale until the log replays. The task row is different: a dispatcher that cannot claim it must wait, or two workers could send the same task.

**How do you rate-limit a tenant?**
At accept time, per-tenant token bucket on requests and on estimated tasks (segment size), returning `429`; within `bulk`, weighted fair dequeue across tenants.

## 3. Common mistakes

- Treating `202` or `SENT` as "the user got it".
- Checking preferences only when the request arrives.
- Retrying in a sleeping worker, so a stuck provider freezes the pool.
- One global queue with a priority flag and believing it isolates traffic.
- Retrying permanent errors (invalid number) and paying for each attempt.
- Saying "use Kafka for exactly-once" for external side effects.
- Forgetting expiry: a late OTP or "your ride is here" is worse than none.
- Expanding a 20 M segment inside the API call.

## 4. Variations

| Variation | What changes |
|---|---|
| In-app only, real-time | Delivery through a WebSocket gateway; offline users read from an inbox store; presence lookup replaces providers |
| Only OTP / security | Tiny volume, extreme latency focus; multi-provider and cross-channel fallback dominate; duplicates acceptable |
| Digest emails | Aggregation window per user; state is "pending items per user"; send once per window |
| Multi-region | Region-local accept and dispatch; preferences replicated; dedup keyed regionally (see [Parking Lot](PARKING-LOT.md)) |
| Webhooks to customers instead of users | Destination is a customer endpoint; per-endpoint rate limit, signing, retries for days, endpoint disable after failures |

## 5. Self-check

1. Why can the order service not just call the notification API after committing the order?
2. What is the task ID made of and why must it be deterministic?
3. Give the numbers that show providers, not CPU, are the bottleneck.
4. Which failures should not be retried?
5. What does push `DELIVERED` actually mean?
6. When is fail-closed on preferences correct, and when not?
7. How would you prove `bulk` never delays `critical`?
8. Where are the duplicate windows that remain after all mechanisms?
