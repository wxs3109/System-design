# How to use core concepts

Each topic in this stage explains one kind of problem. This lesson shows the method that connects them, using one small example. You do not need to know the mechanisms yet.

## Six-step decision-making method

An online shop has one jacket left. Two customers press "Buy" at the same moment. Follow that order through six questions.

### Choose a business action

Pick one thing that a user does, not a whole system. Here it is *placing an order*. Browsing the shop is another action with other needs, so it gets its own answers.

### Define invariants and success

An **invariant** is a rule that must never be broken. Placing an order has two:

- the shop never sells more jackets than it has;
- one purchase creates at most one order, even if the request is sent twice.

**Success** needs a definition too. "Order placed" means that the order and the reduced stock are saved. It does not mean that the confirmation email has been sent.

### Define load and service objectives

- **Peak load:** 500 order requests/s, most of them for the same few items.
- **Speed:** 99% of orders are answered within one second.
- **Availability and freshness targets;** for example, 99.9% of valid orders get a correct answer, and the stock shown on a product page is at most one minute old.

### Choose visibility and failure guarantees

Who must see a change, and how soon? The next *order* must see the reduced stock at once. Otherwise the jacket is sold twice. The product *page* may show the old number for a minute.

“Eventually consistent” is not a sufficient contract. It only says that the copies will agree some time after the changes stop, if they can reach each other. Say which action may see old data, and for how long.

### Match each mechanism to a problem

Only now choose tools. Each one must answer a problem that you have already found:

| Problem | Mechanism | What it does not solve |
|---|---|---|
| Two buyers, one jacket | The database reduces the stock only if some is left, in one step | The same customer ordering twice |
| The same request sent twice | Each purchase has its own number, which the database accepts only once. A repeated number returns the first order | Slow emails |
| The email takes too long | Save the order, then send the email in the background | An email that is lost |

The purchase number, the order and the new stock must be saved together or not at all. Otherwise a crash in between could reduce the stock without an order.

The last column is important. It shows where to look next.

### What happens if something fails?

Follow the order again and stop it at each step:

1. **The reply is lost.** The customer sends the same purchase again. Its number is known, so the shop returns the first order.
2. **The server crashes after saving the order.** The order is safe. Who notices that the email is missing?
3. **The database cannot be reached.** The shop refuses the order instead of guessing.

A question without an answer, like the one in step 2, tells you which topic to study next.

## News Feed: when to defer distribution

### Why synchronous distribution is expensive

An author with one million followers publishes a post. Before it answers "published", the service adds the post to every follower's feed. It can write 50,000 feed entries per second, so the author waits 20 seconds.

It can get worse. The service fails after 600,000 entries. Some followers have the post, others do not, and the author sees an error. Should the author try again?

### Redefine success

Ask what "published" must mean:

- **Accepted:** the post and the task of delivering it are saved together. Both survive a server restart.
- **Finished:** the followers can see it.

The author needs the first one now. The second one may take a few seconds or longer. So save the post and the task, reply, and let background workers do the rest:

```mermaid
flowchart LR
    A[Save post and task] --> B[Reply: published]
    A --> C[Queue] --> D[Workers] --> E[Followers' feeds]
```

The author now waits for one save, perhaps 20 ms. The million writes have not disappeared. They still take about 20 seconds, but the author no longer waits for them. If every follower had to see the post within ten seconds, this change alone would not be enough.

### New obligations after deferring distribution

"Accepted" is a promise, and the service must now keep it:

| What can go wrong | What the design needs |
|---|---|
| A task runs twice | At most one entry per follower and post |
| Tasks pile up | A measurement of how long posts take to appear |
| A task disappears without an error | A regular comparison of feeds with saved posts |
| The author deletes the post in the meantime | A check that the post still exists before it is shown |

Defer work only if the user can accept the delay and you can meet these obligations. [Asynchronous processing](05-synchronous-asynchronous-and-event-driven-architecture/README.md) explains how. The complete case is [News Feed Evolution](../06-case-design/02-specific-application-system/03-news-feed/README.md#how-the-nine-versions-build-on-each-other).

## Ticket booking: when CAP matters

A booking system runs in two regions, East and West. One seat is left. Then the connection between the regions breaks:

| Time | East | West |
|---|---|---|
| 10:00:00 | Cannot reach West | Cannot reach East |
| 10:00:01 | Ana asks for the seat | |
| 10:00:02 | | Ben asks for the seat |

Both regions are running, and in both the seat looks free. Neither can ask the other. Compare two designs:

- **Both regions may confirm.** Ana and Ben own the same seat.
- **One region is in charge of the seat, and the other refuses.** The seat is sold once, but Ben cannot book for now.

While the connection is broken, no design can let both regions confirm this seat on their own and still guarantee one owner. That is the idea behind **CAP**: when parts of a system cannot communicate, an operation must give up one of two guarantees. Either some answers may be based on old data, or some requests get no real answer. A refusal protects the seat, but Ben did not get what he asked for.

Decide it for each operation. What does a wrong or old answer cost?

| Operation | Cost of an old answer | While the connection is broken |
|---|---|---|
| Search for events | Almost nothing | Answer from the local copy |
| Show the seat map | A click on a seat that is gone | Show it with the time of the last update |
| Reserve a seat | Two owners | Only the region in charge may confirm |
| Send the confirmation | Nothing. The booking is already decided | Send it. If the email service cannot be reached, save it and try again |

CAP is about this broken connection only. If the regions can communicate and booking is slow, look at latency instead. [CAP and consistency models](03-cap-and-consistency-model/README.md) gives the exact definitions. For the case, see [Ticket Booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md).

## Explaining a design choice in an interview

"I would use a cache and a queue" invites the question "Why?" Start with the action instead, and let the tools follow. This is the jacket example, told in under a minute:

> The action is placing an order. We must never sell more than we have, and one purchase creates at most one order. I reply when the order and the reduced stock are saved together. The email can follow later: its task is saved with the order, so a worker can still send it after a crash. At the peak we get 500 order requests per second, mostly for a few items. The database reduces the stock only if some is left, and it accepts each purchase number once, so a repeated request returns the first order. The cost is that orders for a popular item wait for each other. I would test it with 1,000 buyers for ten jackets: never more than ten orders, and exactly ten if nothing fails. Then I would repeat a successful request and check that the stock does not change.

Listen for the parts: the **rule**, what **success** means, what can **wait** and how it **recovers**, the **load**, the **mechanism**, its **cost** and the **test**. Try the same with the feed or the last seat.

## Concepts, components and cases

This table is a map, not something to learn now. Come back when you meet one of these problems:

| Your problem | Mechanism | What it does not solve |
|---|---|---|
| The same data is read again and again | [Cache](../05-general-design-patterns/01-cache-read-path/README.md) | Old data |
| Work can be done later, or arrives in bursts | [Queue](05-synchronous-asynchronous-and-event-driven-architecture/02-how-to-asynchronously-message-model-and-selection.md#work-queues-and-competing-consumers) | Work that is done twice |
| A machine fails, or there are too many reads | [Replica](03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md) | Deleted data. It is not a backup |
| The data or writes are too much for one machine | [Shard](08-partition-sharding-and-hotspot/README.md) | One very popular item |
| A request got no reply | [Retry](06-idempotency-retry-and-deduplication/README.md) | Doing the same thing twice |
| A service you call keeps failing | [Circuit breaker](07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md) | What to show the user instead |
| Only one worker at a time may do something | [Distributed lock](09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md) | A slow worker that continues after losing the lock |
| Data is saved, but the message about it gets lost | [Outbox](05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md) | Messages that arrive twice |

After this stage, [Infrastructure Components](../04-Infrastructure-Components/README.md) shows the products that provide these mechanisms, and [Case Design](../06-case-design/README.md) combines them into complete systems.
