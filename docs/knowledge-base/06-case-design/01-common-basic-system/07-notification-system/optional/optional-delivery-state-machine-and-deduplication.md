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
    QUEUED --> EXPIRED: past expires_at
    RETRY_WAIT --> SUPPRESSED: consent withdrawn
    RETRY_WAIT --> SENDING: due and new lease claimed
    RETRY_WAIT --> EXPIRED: past expires_at
    SENDING --> FAILED: permanent error
    RETRY_WAIT --> DEAD: max attempts
    SENT --> DELIVERED: receipt
    SENT --> BOUNCED: receipt
    QUEUED --> CANCELLED
    RETRY_WAIT --> CANCELLED
```

For push, each device send record runs this state machine on its own.

Rules:

- Claim only a queued or due retry task with no valid lease and time remaining. Atomically enter `SENDING` and set a fresh lease token, owner and expiry. Fence completions by token. Two dispatchers holding the same redelivered message: one wins.
- The lease must exceed provider timeout plus margin (for example timeout 5 s, lease 30 s). If a dispatcher dies after the provider accepted, the lease expires and the task is retried: this is the remaining duplicate window.
- Terminal states are absorbing; receipts only move forward by rank.

## 2. Where duplicates remain

| Window | Cause | Mitigation |
|---|---|---|
| Provider timeout | Unknown outcome | Provider idempotency reference when supported; per-category retry policy |
| Crash after provider accept, before `SENT` write | Lease expiry retries | Write `SENT` immediately; keep the window milliseconds wide |
| Failover A → B | A may have sent | Accept a possible duplicate for `critical`. For other traffic, switch only after confirming A did not send. |
| Two requests with different keys for the same business event | Caller bug | Optional content hash dedup per user over minutes (catches only exact repeats) |

## 3. Idempotency key retention

Keep `(tenant, key)` at least as long as caller retries can happen (24 h is common). Store a hash of the body to detect key reuse with a different payload and reject it.

## 4. Scale of the CAS

At 500,000 tasks/s, two to three conditional writes per task mean 1–1.5 million conditional writes/s. Partition by `task_id` to spread that load. Queue ownership can reduce contention, but a rebalance can leave a stale consumer running. Keep the durable claim and reject stale completions by lease token.
