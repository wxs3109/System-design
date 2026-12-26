# Local Transactions, Two-Phase Commit and Sagas

## Keep the atomic boundary small

"Atomic" means: all of it or none of it. In one database, you get this for free. So before you look for a clever protocol, ask **what really has to happen together**.

A user publishes a post. The post must be saved, the search index changes, the followers' feeds change, and a counter grows. Only *one* of these four is the fact. The other three can be calculated from it. So save the post and an [outbox](../05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md#transactional-outbox) row in one local transaction, and let the rest follow a second later. See [News Feed Outbox](../../06-case-design/02-specific-application-system/03-news-feed/01-news-feed-progressive-design-mainline.md#prepare-the-list-before-ben-asks).

Most "distributed transactions" disappear with this question. The rest of the lesson is about those that do not.

## Why a local rollback cannot undo a remote charge

Buying a ticket needs three things: a seat (our database), a payment (another company), and a ticket (another service). This looks good, and it is wrong:

```pseudocode
begin local transaction
    hold_seat()
    call_payment_provider()      # takes 2 s, then a timeout
    create_ticket()
commit
```

The timeout raises an error, and the database undoes the seat. But the provider may have taken 100 from Ana's card. **A rollback reaches only its own database.** Ana has paid and has no seat.

There is a second problem. During the two seconds, the row of the seat is locked, and everybody else waits.

## Two-phase commit

If all systems belong to you and support it, there is a protocol for "all or none". A coordinator asks twice:

| Phase | Coordinator | Shard 1 | Shard 2 |
|---|---|---|---|
| 1. Prepare | "Can you do it?" | Saves everything needed, keeps the lock: "Yes" | "Yes" |
| 2. Commit | Saves the decision: "Do it" | Commits | Commits |

If one says no, the coordinator tells everybody to undo it.

The weak point is between the phases. Shard 1 has said yes, and now the coordinator is gone. May shard 1 commit? Perhaps shard 2 said no. May it undo? Perhaps the others have committed. It can do neither. It keeps its locks and waits until the decision can be read again. Until then, everybody who needs these rows waits, too.

So **two-phase commit (2PC)** fits short transactions between databases that you control. A payment provider does not take part in it, and an email cannot be "prepared".

## A Saga coordinates local transactions

A **saga** gives up "all at the same moment". Every step commits alone, and for every step you know how to make it good again:

```mermaid
flowchart LR
    A[Create order] --> B[Hold seat] --> C[Charge payment]
    C --> D[Confirm seat] --> E[Issue ticket]
```

| Step | If a later step finally fails |
|---|---|
| Hold the seat | Free the seat |
| Charge 100 | **Refund** 100 |
| Confirm the seat | Cancel it |

Suppose that the ticket service says: "This is not possible." Then go back: cancel the seat, refund the money, close the order.

*Finally* fails is important. If the ticket service only does not answer, the ticket may exist. First find out. Otherwise you refund somebody who then walks into the concert.

The price of a saga is that others can see the states in between. For some seconds, there is an order that is paid and has no ticket. So show it honestly: "Paid. Your ticket is being issued."

## Orchestration versus choreography

Who knows what comes next?

### Orchestration

One service leads. It calls each step, saves the progress and decides what comes next. "Where is order 77?" You ask one service.

### Choreography

Nobody leads. Each service listens to events and announces its own result. A new listener, such as statistics, is easy to add. But where is order 77? You have to look in four places.

For a process with money, a time limit and a way back, choose a leader. For "tell everybody who is interested", events are better.

## Compensation is not rollback

A rollback makes it look as if nothing had happened. A refund cannot do that. Ana sees two lines on her bank statement, 100 out and 100 in. The provider may keep its fee. And the refund is a remote call itself, so it can time out.

So treat a refund like a payment: its own number, saved before the first attempt, the same in every retry, and followed until it is confirmed. Some things cannot be made good at all. You cannot take back an email. Put such steps at the end.

## Booking and payment recovery

The difficult case: the seat is held until 20:10, and the charge with the number `p_9` gets a **timeout**. Do not charge again. Ask for `p_9` until there is an answer:

- "Paid", at 20:08: confirm the seat.
- "Paid", but only at 20:12: the hold is over. Give another seat or a refund, *not* Ben's seat.
- "Declined": free the seat.

See [Ticket Booking](../../06-case-design/02-specific-application-system/08-ticket-booking/01-ticket-booking-progressive-design-mainline.md#when-the-payment-comes-too-late) and [Payment System](../../06-case-design/02-specific-application-system/09-payment-processing/01-payment-processing-progressive-design-mainline.md#the-answer-does-not-come).

## Choosing a transaction mechanism

| Situation | Choose |
|---|---|
| Everything is in one database | Local transaction |
| One fact, and others only follow | Local transaction and outbox |
| Several databases of your own, short, and really all or none | 2PC. Know what happens if the coordinator fails |
| Another company takes part, or it takes minutes | Saga |
