# Concurrent Updates and Transaction Isolation

## A race for the last seat

Assume that there is only one seat left and two requests are executed at the same time:

| Step | Request A | Request B |
|---|---|---|
| Read | Sees `AVAILABLE` | Sees `AVAILABLE` |
| First write | Sets `held_by = A` | Still relies on the earlier read |
| Second write | Reports success | Sets `held_by = B` and reports success |

Both clients believe they reserved the seat. Atomic reads and writes alone do not prevent this check-then-act race. **Check the condition and change the state in the same atomic operation.**

## Conditional seat reservation

```sql
UPDATE seats
SET state = 'HELD',
    hold_id = :hold_id,
    expires_at = :expires_at
WHERE show_id = :show_id
  AND seat_id = :seat_id
  AND state = 'AVAILABLE';
```

Require a unique `(show_id, seat_id)` and report success only after exactly one row changes and the transaction commits. Zero rows means the predicate did not match; query by hold ID if this is a retry.

Use a conditional update when:

- The invariant concerns one seat or inventory record;
- The predicate can be evaluated atomically at the store;
- The database can sustain the write rate on that record.

A read for display is not a reservation. Another request can change the seat before the next write.

## Common concurrency anomalies

| Anomaly | Meaning | Example |
|---|---|---|
| Lost update | A write based on stale data overwrites another edit | Two editors change a document and one edit disappears. |
| Dirty read | A transaction sees uncommitted data | A balance includes a transfer that later rolls back. |
| Non-repeatable read | Re-reading a row returns a different value | A reviewer sees the same order change status mid-transaction. |
| Phantom read | Repeating a predicate query returns a different set of rows | A new reservation appears in a second scan. |
| Write skew | Independent writes based on the same snapshot jointly break an invariant | Both on-call doctors go off duty. |

Stronger isolation can increase waiting, coordination or aborts. Choose the weakest level that, together with constraints and conditional writes, preserves the invariant.

## How to choose isolation strength

### Read Committed

Read committed prevents dirty reads. A conditional update by primary key can protect one seat, but counting reservations and then inserting another row can race with a competing transaction.

### Repeatable read and snapshot isolation

Check how the database implements repeatable read. Snapshot isolation provides a stable snapshot but permits write skew across rows. Protect the shared invariant with an appropriate constraint, a common write target or serializable execution.

### Serializable

Suitable for critical invariants that must behave like serial execution of transactions, such as complex allocations of scarce inventory. The cost is more lock waits or transaction retries.

Explain the anomaly and how the chosen database prevents it. The isolation level name alone is not an implementation argument.

## Enforce invariants at the authoritative store

Match the safeguard to the invariant:

- Unique constraint: prevent duplicate live keys;
- Check constraint: reject invalid values in a row;
- Conditional update: change a row only if its prior state matches;
- Transaction: commit related rows together;
- Compare-and-set: reject a write based on an obsolete version.

For example, enforce `UNIQUE (show_id, seat_id)` on the current inventory table and `UNIQUE (merchant_id, operation, idempotency_key)` on merchant requests.

An in-process mutex cannot protect against writes from another instance. A cache lock can expire. Keep the final invariant at the authoritative store.

## Seat hold lifecycle

In [Ticket Reservation System](../../06-case-design/02-specific-application-system/08-ticket-booking/01-ticket-booking-progressive-design-mainline.md#5-pressure-concurrent-buyers-on-the-same-seat):

1. `Seat` is the inventory fact and the database is the authoritative source.
2. A conditional update moves the seat from `AVAILABLE` to `HELD` atomically.
3. Reuse the same `hold_id` across retries of one logical hold request.
4. Use authoritative time to enforce `expires_at` and reclaim expired holds.
5. Confirm the booking only after payment succeeds and the matching hold is still valid. If the hold expired, resolve the charge separately.
6. Conditional updates are also used for expired releases to avoid releasing seats that have been renewed or sold.

A popular show can saturate one partition. Give it a dedicated shard, bound admission and buffer short spikes. If you shard by seating area instead, restrict each atomic hold to one area so all seat updates commit in one local transaction.

## Concurrency control trade-offs

| Solution | Advantages | Cost |
|---|---|---|
| Conditional update | Simple atomic predicate | Limited support for cross-row rules |
| Row lock | Serializes conflicting changes | Queueing, deadlocks and long waits on hot rows |
| Serializable isolation | Protects invariants across rows when the transaction checks them | Aborts and retries can reduce throughput |
| Single-partition serialization | Simple conflict handling | One hot partition can cap throughput |
| Asynchronous queue | Buffers bursts and can order requests by key | Acceptance does not guarantee a seat |

A cache lock alone cannot protect a seat through lease expiry, failover or a paused process. Enforce ownership at the authoritative store.
