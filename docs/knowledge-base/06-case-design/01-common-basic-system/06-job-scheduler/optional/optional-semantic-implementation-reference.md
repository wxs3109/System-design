# Optional: scheduler transaction boundaries

These SQL examples use data-modifying common table expressions. Assume unique execution IDs, a fresh attempt ID and lease token per claim, and a lease deadline derived from the database clock. Initialize `executions.attempt_number` to zero for each new execution. A failed insert rolls back its paired update.

## 1. Enqueue and publish intent atomically

```sql
BEGIN;
WITH queued AS (
    UPDATE executions
    SET status = 'QUEUED', queued_at = CURRENT_TIMESTAMP
    WHERE execution_id = :execution_id
      AND status = 'SCHEDULED'
      AND due_at <= CURRENT_TIMESTAMP
    RETURNING execution_id
)
INSERT INTO execution_outbox(message_id, execution_id, status)
SELECT :message_id, execution_id, 'PENDING' FROM queued;
COMMIT;
```

If cancellation wins, `queued` is empty and the insert writes zero rows. For a retry, use `RETRY_WAIT` and check `next_attempt_at` instead. The publisher marks a row `SENT` only after durable broker acknowledgment.

## 2. Claim and acknowledgment

```sql
BEGIN;
WITH claimed AS (
    UPDATE executions
    SET status = 'RUNNING',
        current_attempt_id = :attempt_id,
        attempt_number = attempt_number + 1,
        lease_token = :lease_token,
        lease_expires_at = :expires_at
    WHERE execution_id = :execution_id
      AND status = 'QUEUED'
    RETURNING execution_id, current_attempt_id, attempt_number
)
INSERT INTO attempts(execution_id, attempt_id, attempt_number)
SELECT execution_id, current_attempt_id, attempt_number FROM claimed
RETURNING attempt_id, attempt_number;
COMMIT;
```

Use the returned attempt ID and number only **after commit**:

- Failed or uncertain commit: do not acknowledge or execute. Redelivery and lease recovery resolve the outcome.
- Commit with no returned row: acknowledge the duplicate or stale message without executing.
- Commit with one returned row: acknowledge and run under that lease. A crash after acknowledgment is recovered by the lease reaper.

## 3. Lease expiry and fencing

For an expired attempt with retries remaining, recheck the values observed by the scan. Use the same guards when marking an exhausted execution `FAILED` instead.

```sql
UPDATE executions
SET status = 'RETRY_WAIT',
    next_attempt_at = :next_attempt_at
WHERE execution_id = :execution_id
  AND status = 'RUNNING'
  AND current_attempt_id = :observed_attempt_id
  AND lease_token = :observed_lease_token
  AND lease_expires_at = :observed_expiry
  AND lease_expires_at <= CURRENT_TIMESTAMP;
```

Zero rows means the observation is no longer actionable. Renewals and worker results require `RUNNING`, the matching attempt and token, and a lease **still valid** at the point of the write. Use a fresh database time reading for that decision rather than a worker timestamp or a stale transaction start time.

A downstream receiver can reject older attempt numbers after seeing a higher one. This cannot undo an earlier effect: deduplicate a one-time action by execution ID.

## 4. Keyset Pagination

```sql
SELECT execution_id, due_at
FROM executions
WHERE status = 'SCHEDULED'
  AND due_at <= :cutoff
  AND (due_at, execution_id) > (:last_time, :last_id)
ORDER BY due_at, execution_id
LIMIT :batch_size;
```

Stable compound sorting avoids large offsets. Cursors only optimize scan progress; losing a cursor should result in overlapping scans rather than permanently skipping tasks.

Periodically rescan overdue buckets from the beginning. A cursor alone can miss an execution inserted behind it. Choose batch size and heartbeat frequency from measured scan delay and write load.
