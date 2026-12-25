# Reliable Delivery: Acceptance, Outbox and Idempotent Consumption

A message passes several stations on its way. Each can fail, and at each one **the operation can succeed while the acknowledgment is lost**. This lesson follows one message from the claim service to the repair service and makes every station safe.

## Three meanings of success

"Did it work?" has three answers:

| Word | For Ana's claim | Who should measure it |
|---|---|---|
| **Accepted** | Claim and message are saved | The reply to Ana |
| **Processed** | The repair service has created a job | The repair service |
| **Visible** | Ana sees "repair company informed" | Somebody who looks at the whole path |

A reply in 200 ms says nothing about the other two. If the repair service has been standing still since yesterday, all replies still look perfect.

## Why independent writes can lose events

Saving the claim and sending the message are two steps in two systems. As the [last topic](../03-cap-and-consistency-model/05-the-boundary-between-transaction-isolation-and-distributed-consistency.md#why-changing-the-order-of-two-writes-is-not-enough) showed, a crash between them leaves a claim that nobody handles, or a repair job without a claim. No order of the two steps is safe.

## Transactional Outbox

Save the claim *and* the message in one local transaction, the message in a table called **outbox**. A separate program, the **relay**, sends it:

```mermaid
sequenceDiagram
    participant S as Claim service
    participant D as Database
    participant R as Relay
    participant B as Broker
    S->>D: Save claim and outbox row
    Note over S: Reply to Ana
    R->>D: Read rows not yet sent
    R->>B: Send message
    B-->>R: Safely stored
    R->>D: Mark as sent
```

Now stop it anywhere. Before the transaction ends, nothing exists. Afterwards, the row waits until the broker has stored the message safely. If the relay crashes just before "mark as sent", it sends the message *again*. So a saved message is not forgotten, but it can be repeated.

## Commit the effect before acknowledging delivery

The repair service receives the message and has two things to do: create the job, and tell the broker "done". Which one first?

| Order | A crash in between |
|---|---|
| "Done", then create the job | The broker forgets the message. **No job** |
| Create the job, then "done" | The broker sends it again. **Perhaps two jobs** |

A lost job leaves no error behind, so nobody looks for it. A repeated message can be recognized. So always save first, and make the repetition harmless. The table `processed_events` allows each pair of consumer and event only once. In one transaction:

```sql
BEGIN;

WITH first_time AS (
    INSERT INTO processed_events (consumer, event_id)
    VALUES ('repair', 'evt_901')
    ON CONFLICT (consumer, event_id) DO NOTHING
    RETURNING event_id
)
INSERT INTO repair_jobs (claim_id, status)
SELECT 'claim_17', 'NEW' FROM first_time;

COMMIT;
```

Only after the commit does the service say "done". The first insert returns a row only if the number is new. If the message comes again, `first_time` is empty, so no job is created. If the transaction fails, both rows are gone and the next attempt starts clean.

This works because number and job are in the *same* database. An email is not. For that, see [external side effects](../06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md#external-side-effects).

## Delivery guarantees and their limits

| Name | What happens after a failure | Good for |
|---|---|---|
| At most once | The message is not sent again. It may be lost | Measurements that nobody misses |
| At least once | It is sent until somebody says "done". It may come twice | Almost everything |
| Exactly once | The output and the position of the last message are saved together, inside *one* system. After a crash, it continues from there | Calculations within a stream platform |

If a product promises "exactly once", ask where the promise ends. It cannot include an email that another company sends. The practical goal is **at least once, with an effect that happens only once**.

## Choosing an idempotency mechanism

How do you recognize a repetition? For "create the job for claim 17", a unique key on `claim_id` is enough: there can be only one. For "add 20 points", save the `event_id` together with the points. The [next topic](../06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md) shows how to choose.

## Schema evolution and compatibility

The claim service wants to send amounts in cents instead of euros. It changes `amount: 50` to `amount: 5000`. The statistics service has not been updated and reports damages a hundred times too high. No error appears anywhere.

- **Never change the meaning of a field.** Add a new one, `amount_cents`, and send both for a while.
- **Add only optional fields,** and check that the receivers ignore what they do not know.
- **Remove a field only when nobody reads it any more.** Remember the messages that are still stored: next month somebody may replay January.

So test both directions: the old receiver with new messages, and the new receiver with old ones.

## Reconciliation catches silent omissions

Retries repair what *failed*. But suppose that a filter in the repair service ignores claims without a postcode. There is no error, no retry and no alarm. There are only customers who wait.

To find that, compare the two ends once a day:

| Yesterday until midnight | Count |
|---|---:|
| Claims in the claim service | 1,000 |
| Repair jobs that belong to them | 997 |

The counts tell you that something is wrong, but not which claims are missing. So compare the claim numbers. Choose the end time so that normal delays are over. Otherwise you count work that is only late.

Then find the reason, correct the filter, create the missing jobs, and compare once more. A unique key on `claim_id` makes sure that a repetition does no harm.
