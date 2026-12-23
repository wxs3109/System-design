# Transaction Isolation and Distributed Consistency

Transaction guarantees, replication and CAP answer different questions:

- **Atomicity:** do all writes in one transaction commit together or none at all?
- **Isolation:** which effects of concurrent transactions can a transaction observe?
- **Replica consistency:** in what order can clients observe writes across replicas?
- **CAP:** which operations sacrifice availability or linearizability during a partition?
- **Business invariants:** do balances remain conserved and reservations stay within capacity?

A primary can commit a valid ACID transaction while a follower still returns old data. Conversely, linearizable single-key writes need not provide atomicity across keys.

## Which anomalies can each isolation level prevent?

| Isolation level | Guarantee | Limit or cost |
|---|---|---|
| Read committed | Prevents dirty reads | Repeated reads can differ. Check how the database handles competing updates. |
| Repeatable read | Protects repeated reads of the same rows from concurrent changes | Snapshot timing and protection against phantoms vary by implementation. |
| Snapshot isolation | Transactions read a consistent snapshot; concurrent writes to the same row cannot both commit. | Write skew can violate an invariant across different rows. |
| Serializable | Committed transactions are equivalent to some serial order. | May require retries. The order need not respect real time. |
| Strict serializability | Serial execution that respects real-time order | Coordination can add latency or block progress. |

Check the documented behavior of the actual database. Isolation level names alone do not settle snapshot timing or phantom protection.

## Example: Write Skew under Snapshot Isolation

The hospital requires at least one doctor on duty at any time. In the initial state, both A and B are on duty:

1. Transaction T1 sees B on duty and takes A off duty;
2. Concurrent transaction T2 reads the same snapshot, sees A on duty and takes B off duty;
3. The transactions modify different rows, so both can commit without a write-write conflict;
4. Neither doctor is on duty. The cross-row invariant has failed.

Use serializable isolation and retry aborted transactions, or conditionally decrement a shared `on_duty_count` only if it exceeds one, in the same transaction as the schedule change.

A transaction alone does not protect every predicate read by the application.

## Why a committed profile edit can look stale

A profile transaction changes a nickname and avatar atomically. A subsequent GET on a lagging replica returns both old values. Atomicity holds, but read-your-writes does not.

To provide read-your-writes:

- Read from the authoritative primary until replication catches up, or use a version token.
- For the token approach, return the commit log position with the write response.
- Include that position as a minimum on subsequent reads. Wait for a follower that has applied the write or route to the primary.
- If neither can meet the minimum by the deadline, report unavailability instead of returning stale data.

## Prefer a local transaction when the invariant fits

Colocate related rows on one shard when possible. Cross-service atomic commit requires coordination, recovery of prepared participants and potentially longer waits.

If reservation and order creation must commit together, consider one authoritative database. If separate services own those changes, compare:

- **Distributed transaction:** coordinate atomic commit across participants. Prepared transactions can block while the outcome is unknown.
- **Saga:** commit steps independently and compensate on failure. This exposes intermediate states, so it is not a substitute if strict atomicity is required.

## Compensation across services

A travel workflow books a flight, then attempts to reserve a hotel room. If the hotel rejects the reservation, the workflow asks the airline to cancel the flight. Cancellation is a new operation that can fail or incur a fee. It cannot erase the original reservation.

Compare [local transactions, 2PC and Sagas](../09-concurrency-control-and-distributed-transactions/03-local-affairs-2pc-and-saga.md). Check these boundaries:

- Which services, shards and external systems share the invariant?
- Can users see intermediate states? Can the system compensate for actions taken in those states?
- During a partition or timeout, should the service wait, reject or accept pending work?
- Could a stale replica or cache drive an invalid transition?

A financial ledger usually records a reversing entry rather than deleting the original debit. That is compensation, not rollback.

## Why changing the order of two writes is not enough

If the database commits first, a crash can prevent publication. If the event is published first, a consumer can act on a database write that later rolls back. Swapping the order does not make the writes atomic.

Use a [transactional outbox](../05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md#transactional-outbox):

1. Commit the business change and outbox row in one database transaction.
2. Have a relay publish committed events and persist its progress.
3. Give each event a stable ID and make consumers idempotent because the relay may publish twice.
4. Monitor the age of the oldest unpublished event and support replay.

The outbox makes the change and publication intent atomic. It does not remove the need for idempotent consumption. See [Outbox Events and Derived Indexes](../../06-case-design/02-specific-application-system/03-news-feed/04-asynchronous-index-version-news-feed/02-outbox-events-and-derived-indexes.md#derived-index).

## Cache and index consistency

A database commit is only one step. Ask:

- In cache-aside, can an in-flight read refill an invalidated entry with stale data? How long can it survive?
- How long may the search index lag behind the database commit?
- After a permission change, how do the CDN and service caches enforce revocation?
- Will the deletion be overwritten by an older update due to out-of-order events?
- After a restore, do consumer offsets match the recovered database position?

On sensitive paths, enforce revocation or deletion at the authority before cleaning derived views. A delay that is acceptable for displaying a new post may be unacceptable when hiding a deleted one.

## Choosing transaction and replication guarantees

1. Write down the business invariant and its scope.
2. Try to enforce it within one transaction on one partition.
3. Choose an isolation level and define how to retry aborted transactions.
4. Specify which replicas can serve reads and which session guarantees they must honor.
5. For cross-service operations, decide whether atomic commit is necessary or compensation is acceptable.
6. Publish derived updates through an outbox or change data capture.
7. Plan how to restore backups, align consumer offsets and rebuild indexes and caches.

This avoids using eventual consistency to excuse a lost event or paying for global coordination to protect a local invariant.
