# Product Capabilities and Application Responsibilities

The last lesson asked what a product promises. This one looks at the other side: what is left for you, even if the product keeps every promise?

Each row is a product that works perfectly, and a shop that still has a problem:

| Product | What it does | What still goes wrong | Your part |
|---|---|---|---|
| **Database** | Saves all of a transaction or nothing | Both buyers get seat 12, because the program looks first and writes later | Conditional update, unique key |
| **Message queue** | Delivers again after a crash | The parcel is sent twice | Make repetition harmless |
| **Event stream** | Keeps the order in a partition | "Paid" and "cancelled" are in different partitions | The order number as the key |
| **Cache** | Deletes entries after their time | An old price is shown for ten minutes | Decide how old is acceptable |
| **Object storage** | Keeps files safe | Files that belong to nobody pile up | Compare files with the database |

Read the third column again. In no row is the product broken. It does not know your business. It cannot know that a seat may be sold only once.

## Multi-region writes and disaster recovery

"Runs in several regions" is a promise that is easily misunderstood. Ask what happens if both regions change the *same* thing:

| Data | Both regions change it | What you must decide |
|---|---|---|
| Name in a profile | One of the two wins | Is it all right to lose one? |
| Shopping cart | Join both | How do you handle a removed item? |
| Seat 12 | **Two owners** | Only one region may sell it |

The product can copy the change. It cannot decide which of the two buyers goes home.

And as always: a copy in another region also copies a wrong deletion. You still need [backups](../07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md#replication-backup-and-reconciliation).

## Responsibilities the application retains

Three things stay with you, whatever you buy:

- **The rules of the business.** One seat, one owner. Refunds are never higher than the payment. Write them as unique keys, conditions and allowed state changes.
- **What happens between two products.** A database is safe, and a queue is safe. But a saved order does not send a message by itself. An outbox records what must still be sent.
- **The proof that the result is right.** "All servers are healthy" says nothing about the 300 missing tickets. Compare orders with payments, and files with the database.

## Product Contract Template

Fill in one table per product. Here is the ticket shop's event stream:

| | |
|---|---|
| **What for?** | Tell parcel, email and statistics about new orders |
| **We rely on** | A confirmed event is on three servers in different zones. The order is kept in one partition. Events are kept for seven days |
| **Settings for this** | Confirmation only after enough copies have saved it. Partition key: order number |
| **It does not promise** | One order over all partitions. "Exactly once" for emails |
| **We do ourselves** | Outbox. Consumers remember event numbers. New fields must not break old consumers |
| **If it fails** | Events wait in the outbox. We can wait for about two days before the disk is full |
| **How we know** | Alarm if the oldest waiting event is older than one minute. Comparison every night. A replay is practised every three months |

The row "It does not promise" is the most valuable one.
