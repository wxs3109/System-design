# Transaction Isolation and Distributed Consistency

"We use transactions, so our data is consistent" mixes up several questions:

| Question | Name |
|---|---|
| Are all writes of one transaction saved, or none? | Atomicity |
| What can transactions see of each other while they run? | Isolation |
| Which version does a reader get from a *copy*? | Replica consistency |
| What happens when copies cannot communicate? | CAP |

A database can do the first two perfectly and still return old data from a follower. The next two examples show one problem of each kind.

## Which anomalies can each isolation level prevent?

A hospital needs at least one doctor on duty. Ana and Ben are both on duty, and both want to go home:

| Step | Ana's transaction | Ben's transaction |
|---|---|---|
| 1 | Reads: two doctors on duty | Reads: two doctors on duty |
| 2 | "Ben stays". Sets Ana to off duty | "Ana stays". Sets Ben to off duty |
| 3 | Commits | Commits |

Now nobody is on duty. Each transaction was correct alone. Which isolation level would have stopped them?

| Isolation level | What it prevents | Doctors |
|---|---|---|
| Read committed | Reading changes that are not committed | Fails |
| Snapshot isolation | Rows that change between two reads. If two transactions change the *same row* at the same time, only one can commit | Fails: they changed different rows |
| Serializable | Every result that could not happen one after the other | Prevented |

Check the manual of your database, because the names do not mean the same everywhere.

## Example: Write Skew under Snapshot Isolation

The doctors' problem is called **write skew**: two transactions read the same snapshot, change *different* rows, and together break a rule that each of them alone would have kept. There are two ways to prevent it:

- **Use serializable isolation.** The database stops one of the two. The application must start that transaction again.
- **Make both change the same row.** Keep an `on_duty_count`, and in the same transaction reduce it only if it is greater than one. The two transactions now conflict, so only one commits. The other has to run again, finds one, and the doctor stays.

## Why a committed profile edit can look stale

Ana changes her nickname and picture in one transaction. It commits. She reloads the page, a lagging follower answers, and she sees the old nickname *and* the old picture.

The transaction did its job: both values changed together. No isolation level on the leader changes what a follower returns. The solution is a [session guarantee](03-consistency-model-and-session-guarantee.md#read-your-writes).

So test the two separately: which rule must hold when transactions run at the same time, and which version may a reader get?

## Prefer a local transaction when the invariant fits

A course has 30 places. An enrolment takes a place and creates an order. Both must happen, or neither. How hard this is depends on where the data is:

| Where are places and orders? | Solution | Cost |
|---|---|---|
| In one database | One local transaction | Almost none |
| In two databases, and both must change together | A distributed transaction (two-phase commit) | If the coordinator fails at the wrong moment, both sides wait with locked rows |
| In two services, and an in-between state is acceptable | A **saga**: one step after the other, and a counter-step if a later one fails | Users can see the in-between state |

Start with the first row. If a rule connects two tables, that is a good reason to keep them in one database, and on one shard.

## Compensation across services

Sometimes you have no choice, because the other service belongs to another company. A travel site books a flight and then a hotel. The hotel is full, so the site asks the airline to cancel.

This cancellation is not a rollback:

- It is a new operation. It can fail, so the site must repeat it safely.
- It may cost a fee.
- The flight really was booked for a while. The customer may already have seen the confirmation.

An accountant works in the same way: a wrong entry is not deleted but balanced by a second one. If the business cannot live with the state in between, do not use a saga. Compare [local transactions, 2PC and Sagas](../09-concurrency-control-and-distributed-transactions/03-local-affairs-2pc-and-saga.md).

## Why changing the order of two writes is not enough

An order is saved in the database, and an event tells the warehouse to pack it. These are two systems, and the server can crash between the two steps:

| Order of the steps | A crash in between leaves |
|---|---|
| Save, then send the event | An order that nobody packs |
| Send the event, then save | A parcel without an order |

Swapping the steps only swaps the problem. The [transactional outbox](../05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md#transactional-outbox) removes it:

1. Save the order *and* a row "tell the warehouse" in one local transaction.
2. A separate process reads such rows, sends the events and marks them as sent.
3. If it crashes after sending but before marking, it sends the event again. So each event has an ID. The warehouse saves this ID *and* the packing job in one transaction. If the ID is already there, it creates no second job.

Watch the age of the oldest event that has not been sent. If it grows, orders are waiting. See [Outbox Events and Derived Indexes](../../06-case-design/02-specific-application-system/03-news-feed/04-asynchronous-index-version-news-feed/02-outbox-events-and-derived-indexes.md#derived-index).

## Cache and index consistency

A cache is a copy too, and no transaction covers it. Here the price of a lamp changes from 40 to 30:

| Step | Reader | Writer |
|---|---|---|
| 1 | Finds nothing in the cache. Reads 40 from the database | |
| 2 | | Saves 30 and deletes the cache entry |
| 3 | Puts 40 into the cache | |

The cache now says 40 until the entry expires, although the writer did everything right. A short lifetime limits the damage. A version number can prevent it, but deleting the entry also deletes its version. So the writer leaves a small marker instead: "at least version 8". The cache then refuses the reader's version 7.

A search index has the same problem when updates arrive in the wrong order. Let it ignore an update with an older version. And for a deleted item or a withdrawn permission, ask the authority before you show the result. See [Deletions and permission revocations](03-consistency-model-and-session-guarantee.md#deletions-and-permission-revocations).

## Choosing transaction and replication guarantees

1. Write down the rule, and which rows it covers.
2. Can one transaction in one database cover it? If so, you need no distributed transaction.
3. Say which replicas may answer which reads.
