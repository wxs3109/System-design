# Idempotent Consumption, Deduplication and Out-of-Order Events

The payment is done, and the event `OrderPaid` goes to other services. A message can arrive twice. The [last topic](../05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md#commit-the-effect-before-acknowledging-delivery) showed why: whoever saves first and confirms afterwards gets the message again after a crash. Here you choose the protection. It depends on what the message *does*.

## Use a natural business key

The warehouse creates one parcel per order. So a unique key on `order_id` is enough. If the message comes twice, the second insert fails, and there is still one parcel.

This is the strongest protection. It works even if the *sender* made a mistake and produced two events with different numbers for the same order. A list of event numbers would not notice that.

## Use an inbox for incremental updates

The points service adds 20 points per order, but it keeps only the balance. A balance of 140 does not tell you which orders are in it. So save the number of the event (here simply the order number) in a table, the **inbox**, in the same transaction as the points:

```pseudocode
begin transaction
claimed = insert_inbox_if_absent("points", event_id)
if claimed == 0:
    rollback
    acknowledge(message)
    return
changed = add_points(customer_id, 20)
if changed != 1:
    rollback
    return error
commit
acknowledge(message)
```

Why must both be in one transaction? If you save only the number and then crash, the points are never added, because the event looks finished. If you save only the points and then crash, they are added twice.

The `changed != 1` check matters as well. If the customer does not exist, nothing was added. Without the rollback, the event would still count as finished.

## Guard state transitions with versions

An order goes through `NEW`, `PAID` and `SHIPPED`. Say in the update which state you expect:

```sql
UPDATE orders
SET status = 'PAID', payment_id = :payment_id, version = version + 1
WHERE order_id = :order_id
  AND status = 'NEW'
  AND version = :expected_version;
```

One changed row: done. No changed row: look why. Usually the order is already `PAID` with the same payment, and this is a harmless repetition. If it is `PAID` with *another* payment, the customer has paid twice.

## Size the deduplication window

The inbox grows. When may you delete old numbers? Only when no repetition can come any more. Add up how long a message can live:

| Where it can wait | Longest time |
|---|---:|
| In the queue | 7 days |
| Then in the dead-letter queue, until somebody replays it | 30 days |
| Together | 37 days |

If you delete numbers after 24 hours, a replay on day 20 adds the points again. So keep them as long as a message can still come back.

## Where exactly-once processing ends

Inside one database, the inbox gives you "once". If the points service also sends an email, a crash between sending and saving can send a second one. Then only the receiver can recognize the repetition, as in the [last lesson](02-idempotent-api-and-external-side-effect.md#external-side-effects).

## Handle out-of-order delivery separately

A repetition is the *same* message twice. Now two *different* messages change places: `OrderShipped` (version 3) arrives before `OrderPaid` (version 2). No list of numbers helps, because both are new.

What you do depends on the content:

- **The whole state:** save version 3, and ignore version 2. It is older.
- **A change such as "+20 points":** apply both, in any order.
- **A change that builds on the one before:** wait for version 2. Then apply 2 and 3.

## Selection guide

| The effect | Protection |
|---|---|
| "There is one X per Y" | Unique key on the business data |
| "Add something" | Inbox, in the same transaction |
| "Go to the next state" | Expected state and version |
| "Another company does something" | Its promise per key, your own record, and a comparison afterwards |
