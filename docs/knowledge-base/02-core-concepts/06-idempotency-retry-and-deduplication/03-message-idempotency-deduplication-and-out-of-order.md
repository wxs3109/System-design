# Idempotent Consumption, Deduplication and Out-of-Order Events

With at-least-once delivery, a consumer can commit its work and crash before acknowledging the message. Redelivery is normal. Choose a guard that protects the actual business effect.

## Use a natural business key

For a feed worker, `UNIQUE(user_id, post_id)` prevents a second entry even if the same post arrives under two event IDs. A deduplication table keyed only by event ID would not detect that case.

## Use an inbox for incremental updates

An account summary must apply each credit once. Require a non-null unique key on `(consumer_name, event_id)` in the inbox and a primary key on `account_id` in the summary. This **transaction pseudocode** checks affected rows explicitly:

```pseudocode
begin transaction
claimed = insert_inbox_if_absent(consumer_name, event_id)
if claimed == 0:
    rollback
    acknowledge(message)
    return duplicate
changed = increment_balance(account_id, amount)
if changed != 1:
    rollback
    return unresolved
commit
acknowledge(message)
```

The claim returns one on insertion and zero only for a previously committed duplicate. A duplicate needs no new write: its original effect already committed. Roll back on any database error and do not acknowledge an uncertain commit. If the account is missing, investigate or retry within budget. Committing the inbox alone would suppress needed work; committing the increment alone would allow a second credit. The event ID must remain stable across retries.

## Guard state transitions with versions

```sql
UPDATE orders
SET status = 'PAID', payment_id = :payment_id, version = version + 1
WHERE order_id = :order_id
  AND status = 'PAYMENT_PENDING'
  AND version = :expected_version;
```

One changed row means the transition succeeded after commit. For zero rows, read the current order. The same payment may already be recorded, a prerequisite may be missing, or a different payment may conflict. Do not treat every mismatch as a harmless duplicate.

## Size the deduplication window

Keep the guard at least as long as the latest possible duplicate. If broker retention, retries and manual replay can run consecutively, a conservative bound including clock error is:

$$
T_{\text{dedupe}} \ge T_{\text{retention}} + T_{\text{retry}} + T_{\text{replay}} + T_{\text{skew}}
$$

Seven days of broker retention and a further 30 days for dead-letter replay make a 24-hour guard inadequate. For unbounded financial replay, keep durable ledger identities. A short-lived cache entry can reduce duplicate work but cannot replace a constraint committed with the effect.

## Where exactly-once processing ends

A stream transaction might cover both the input offset and output record. An external payment or email is outside that boundary. Combine at-least-once delivery with an idempotent effect and reconciliation for unknown outcomes.

## Handle out-of-order delivery separately

If `OrderPaid(version=3)` arrives before `OrderPending(version=2)`, applying both in arrival order regresses the order. Deduplication does not help: these are distinct events.

- Route an aggregate to one ordered partition and preserve processing order where required.
- Use monotonic versions for complete snapshots. Reject stale versions, including updates older than a deletion marker.
- For dependent deltas, pause on a gap and fetch missing events or rebuild from the source. Skipping the gap can lose a legitimate credit.
- If operations commute, apply them in either order but still deduplicate non-idempotent increments.

## Selection guide

| Scenario | Preferred mechanism |
|---|---|
| Unique business relationship | Database uniqueness constraint |
| Increment without a natural key | Inbox and business update in one transaction |
| Entity transition | State and version checks |
| External effect | Provider idempotency key, local ledger and reconciliation |
| Frequent short-term duplicates | Cache in front of durable guards |
