# Optional: delivery state machine and deduplication

Read only after the [main line](../01-notification-system-the-main-line-of-progressive-design.md).

## 1. Task states

```mermaid
stateDiagram-v2
    [*] --> QUEUED
    QUEUED --> SUPPRESSED: preference or suppression list
    QUEUED --> SENDING: CAS with lease
    SENDING --> SENT: provider accepted
    SENDING --> RETRY_WAIT: retryable error or lease expired
    RETRY_WAIT --> SENDING: delay elapsed
    RETRY_WAIT --> EXPIRED: past expires_at
    SENDING --> FAILED: permanent error
    RETRY_WAIT --> DEAD: max attempts
    SENT --> DELIVERED: receipt
    SENT --> BOUNCED: receipt
    QUEUED --> CANCELLED
    RETRY_WAIT --> CANCELLED
```

Rules:

- `QUEUED → SENDING` is a conditional write: `status in (QUEUED, RETRY_WAIT) and (lease expired)`, setting `lease_owner` and `lease_until`. Two dispatchers holding the same redelivered message: one wins.
- The lease must exceed provider timeout plus margin (for example timeout 5 s, lease 30 s). If a dispatcher dies after the provider accepted, the lease expires and the task is retried: this is the remaining duplicate window.
- Terminal states are absorbing; receipts only move forward by rank.

## 2. Where duplicates remain

| Window | Cause | Mitigation |
|---|---|---|
| Provider timeout | Unknown outcome | Provider idempotency reference when supported; per-category retry policy |
| Crash after provider accept, before `SENT` write | Lease expiry retries | Write `SENT` immediately; keep the window milliseconds wide |
| Failover A → B | A may have sent | Accept for `critical`; for `bulk`, do not fail over after ambiguity, only for clean failures |
| Two requests with different keys for the same business event | Caller bug | Optional content hash dedup per user over minutes (catches only exact repeats) |

## 3. Idempotency key retention

Keep `(tenant, key)` at least as long as caller retries can happen (24 h is common). Store a hash of the body to detect key reuse with a different payload and reject it.

## 4. Scale of the CAS

At 500 k tasks/s, each task does 2–3 conditional writes. A wide-column store with lightweight transactions may be too expensive at this rate; a common alternative is to partition the queue by `task_id` so exactly one consumer owns a partition and the dedup check becomes a local lookup in that consumer's state, with the status write being a plain upsert. The cost is that rebalancing moves ownership; the lease still covers that gap.
