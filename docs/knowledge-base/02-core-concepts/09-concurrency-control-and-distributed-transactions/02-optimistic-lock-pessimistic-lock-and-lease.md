# Optimistic Locking, Pessimistic Locking and Leases

## Match the mechanism to contention and duration

- For infrequent conflicts, use optimistic version checks.
- For frequent conflicts in a short transaction, consider a row lock or serialization.
- For long-running ownership across processes, use a lease with fencing.

A distributed lock needs an authority, an expiry policy and a way to reject writes from a former holder that resumes after a pause.

## Optimistic locking with versions and ETags

A client reads version 8 and wants to replace the definition only if that version is still current. The request includes this precondition:

```http
PUT /items/report-42/definition HTTP/1.1
If-Match: "etag-8"
```

Assuming the strong ETag maps to version 8 and the new immutable definition already exists, update its reference conditionally:

```sql
UPDATE items
SET definition_version = :new_definition_version, version = version + 1
WHERE item_id = :item_id AND version = 8;
```

One affected row and a successful commit confirm the update. Zero rows means the object is missing or its version changed. Re-read and merge or ask the user to resolve the conflict.

This works well for infrequent edits to documents or configuration. It avoids holding a lock while someone edits. Under heavy contention, repeated read-modify-retry cycles can make a hot inventory item even busier.

Case: [Saving an item definition](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/07-workload-and-item.md#saving-a-definition).

## Pessimistic lock

The transaction acquires an exclusive or update lock while reading, and other conflicting transactions wait:

```sql
BEGIN;
SELECT * FROM seats
WHERE show_id = :show_id AND seat_id = :seat_id
FOR UPDATE;

UPDATE seats
SET state = 'HELD', hold_id = :hold_id, expires_at = :expires_at
WHERE show_id = :show_id AND seat_id = :seat_id
  AND state = 'AVAILABLE';
COMMIT;
```

Report a new hold only after one row changes and the transaction commits. A single conditional update is enough for this simple predicate; use an explicit lock when additional local checks require it.

- Lock rows in a consistent order to reduce deadlocks.
- Expect queueing on hot rows. Bound waits and handle aborted transactions.
- Resolve an unknown commit outcome before retrying.

Only perform local, fast, and predictable operations in database transactions. Don't hold a row lock waiting for users to pay.

## Leases and renewal

Persist the assignment as `(operation_id, attempt_id, lease_until, fencing_token)`.

Workers renew their leases periodically. If a worker stops renewing, another can take over after expiry. Expiry restores progress but cannot prevent a paused worker from resuming and writing.

## Fencing stale workers

1. Worker A receives token 10 and pauses long enough for its lease to expire.
2. Worker B acquires token 11. The commit store installs it as the current epoch before B starts publishing.
3. A resumes and tries to commit with token 10. The store rejects it.

Check the current token and apply the write atomically. Token 11 can authorize multiple writes during that epoch; do not require a strictly greater token on every write. Use a separate uniqueness or state guard when only one final result may commit.

Case: [Operation and Job Scheduling Domain](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/02-business-domain-design/05-operation-and-job-scheduling-domain.md#scheduling-and-admission).

## What a distributed lock can protect

A distributed lock can help:

- Suppress redundant background work;
- Elect a leader under a suitable ownership protocol;
- Coordinate maintenance tasks;
- Reduce contention by letting losing callers exit early.

Protect financial and inventory invariants with constraints, conditional transitions or fencing at the destination. A lock alone cannot enforce them.

## Choosing a concurrency mechanism

| Scenario | Selection | Failure Handling |
|---|---|---|
| Concurrent report edits | ETag or compare-and-set | Reject the stale precondition, then re-read and merge. |
| Competing seat reservations | Conditional update or short row lock | Report a conflict to unsuccessful callers. |
| Long-running task | Lease and fencing token | Assign a new attempt after expiry and fence the old one. |
| Periodic cleanup | Coordinate workers with a lock | Make cleanup idempotent in case executions overlap. |
| Payment charge | Idempotent state machine and ledger constraints | Query status, handle callbacks and reconcile. |

## Interview Checklist

- What are the conflict probabilities and critical section times?
- Should writing stop or continue when the lock service fails?
- Which clock controls lease expiry, and who renews it?
- How does the destination reject a former holder that resumes?
- Can an external side effect finish after the lease expires? How is the outcome resolved?
- If the lock fails, can the authoritative store still enforce the invariant?
