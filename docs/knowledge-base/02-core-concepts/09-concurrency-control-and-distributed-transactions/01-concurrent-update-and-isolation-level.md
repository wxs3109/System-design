# Concurrent Updates and Transaction Isolation

## A race for the last seat

One seat is left. Ana and Ben press "Reserve" in the same moment:

| Ana's request | Ben's request |
|---|---|
| Reads: seat 12 is free | |
| | Reads: seat 12 is free |
| Writes: seat 12 belongs to Ana | |
| Answers "reserved" | |
| | Writes: seat 12 belongs to Ben |
| | Answers "reserved" |

Both have a confirmation, and the seat belongs to Ben. No server crashed, and every single step was correct. The mistake is the *gap* between looking and writing. In this gap, the world changed.

Making the gap shorter does not help. It only makes the error rarer and harder to find. **The check and the change must be one step, in the place that owns the data.**

## Conditional seat reservation

Say in the update itself what must be true:

```sql
UPDATE seats
SET state = 'HELD', hold_id = :hold_id, expires_at = :expires_at
WHERE show_id = :show_id
  AND seat_id = :seat_id
  AND state = 'AVAILABLE';
```

The database changes a row only while the condition is true, and it lets only one request at a time change the same row. Then it tells you how many rows it changed:

| Request | Rows changed | Meaning |
|---|---:|---|
| Ana | 1 | The seat is hers, as soon as the transaction commits |
| Ben | 0 | The condition was false. Somebody was faster |

Always look at this number. A program that ignores it tells Ben "reserved" as well.

One more case for 0: Ana's reply was lost, and her app sends the request again. Now the seat is not free, because *she* has it. So look up the `hold_id`. If it is the same, answer "reserved".

This is enough whenever the rule is about *one row*: one seat, one stock number, one balance. The next page is about rules that need more than one.

## Common concurrency anomalies

The database runs many transactions at the same time. The **isolation level** says how much one transaction may notice of the others. Here is what can go wrong, always with the same shop:

| Name | Example |
|---|---|
| **Dirty read** | You see a reservation that is not committed yet. A second later, it is cancelled |
| **Non-repeatable read** | You read seat 12 twice in one transaction. First free, then taken |
| **Phantom** | You count the free seats twice. The second time there is a new row in the result |
| **Lost update** | Two people edit the description of the show. Both began with the old text. The second save removes the first change |
| **Write skew** | Two transactions read the same rows, each changes a *different* row, and together they break a rule. See the [two doctors](../03-cap-and-consistency-model/05-the-boundary-between-transaction-isolation-and-distributed-consistency.md) |

You do not have to prevent all of them. A report that is one reservation behind hurts nobody. Ask: *which of these would break a rule of my business?*

## How to choose isolation strength

Take this rule: one customer may have at most four seats per show. Ana has three. She clicks twice, and two transactions run at the same time. Each counts three, and each adds one. Now she has five.

There is no single row that both change. Each one inserts its own. So a condition on the seat does not help. What about the levels?

### Read Committed

You see only committed data, but each statement may see a newer state. This is a common default. It prevents dirty reads. Ana still gets five seats: neither transaction sees the other's new row, because it is not committed.

### Repeatable read and snapshot isolation

The whole transaction sees one fixed moment. This is good for reports. Ana still gets five seats: both snapshots show three.

The name "repeatable read" does not mean the same in every database. Look it up for yours.

### Serializable

The result is as if the transactions had run one after the other. The database stops one of the two and reports an error. Your program must run it *again from the beginning*, and this time it counts four and refuses.

The price is waiting and repeating. If many transactions touch the same data, this can cost a lot.

There is often a cheaper way: **give both transactions the same row to change.** Keep one row per customer and show with the number of seats, and use a conditional update: `count = count + 1 WHERE count < 4`, in the same transaction as the seat. Then the simple level is enough.

In an interview, do not only say "we use serializable". Say which rule is in danger and what stops the second transaction.

## Enforce invariants at the authoritative store

A rule that must always hold is called an **invariant**. Let the database guard it, because the database sees every write:

| Rule | Guard |
|---|---|
| A seat has at most one owner | One row per seat (unique `show_id, seat_id`), and a conditional update |
| The same request does not count twice | Unique key on the request number |
| Stock is never below zero | A check on the column: `stock >= 0` |
| An order and its items appear together | One transaction |

Other places are weaker. A lock inside your program does not know the other nine servers. A lock in a cache can expire while you are still working. A button that turns grey helps the user, but it guards nothing.

You can still use them, to avoid useless work. But if they fail, the rule must hold anyway.

## Seat hold lifecycle

Put it together for the [Ticket Reservation System](../../06-case-design/02-specific-application-system/08-ticket-booking/01-ticket-booking-progressive-design-mainline.md#5-pressure-concurrent-buyers-on-the-same-seat). Ana has ten minutes to pay:

| Step | Condition in the update |
|---|---|
| Hold the seat | It is `AVAILABLE` |
| Sell it after the payment | It is `HELD`, with *Ana's* `hold_id`, and not expired |
| Free it after ten minutes | It is `HELD`, with *Ana's* `hold_id`, and expired |

Why the `hold_id`? Suppose Ana's payment arrives after eleven minutes, and Ben holds the seat now. The seat is `HELD` and not expired, but the hold is Ben's. Without the condition, Ana would get *Ben's* seat. With it, the update changes 0 rows, so give Ana another seat or her money back.

## Concurrency control trade-offs

Start with a conditional update. If you need several checks before the change, lock the row. For a rule over many rows, use one shared counter row or serializable transactions. The stronger the method, the more transactions wait or are repeated.
