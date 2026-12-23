# Event Ordering and Logical Clocks

## Which events must be ordered?

A total order across unrelated operations adds coordination. Choose the smallest scope that preserves the invariant.

| Scope | Example | Mechanism |
|---|---|---|
| Entity | Payment transitions | Version or sequence number |
| User | Actions by one user | Ordered processing by user ID |
| Session | Read-your-writes | Minimum version token |
| Partition | Appended records | Log offsets |
| Global | One shared ledger sequence | Serialized writer or consensus log |

## Happens-before

Event A happens before B if A precedes B in the same process's execution order, A sends a message that B receives, or a chain of these relations connects A to B. If neither event happens before the other, they are concurrent in this model. Physical timestamps alone cannot prove a causal link.

Suppose a user changes their avatar and then publishes a post. A consumer may see the post first. If the product wants the current avatar, look it up at display time. If it requires a particular version, carry that snapshot or dependency version and wait until it is available.

## Sequence numbers

A payment moves from `PROCESSING` at version 7 to `SUCCEEDED` at version 8. A late snapshot of version 7 must not reverse the transition. Use versions for stale-event rejection, gap detection and conditional updates. Recover missing prerequisite deltas rather than blindly skipping them. Offsets from different partitions do not define a shared order.

## Logical clocks and version vectors

### Lamport clocks

Increment a local counter for each event and include it in outgoing messages. On receipt, advance the counter to:

$$
L_{new} = \max(L_{local}, L_{received}) + 1
$$

If A happens before B, then $L(A) < L(B)$. The converse does not hold. A node ID can break ties for deterministic ordering, but the resulting order is not proof of causality.

### Vector clocks and version vectors

Track counters by participant. One vector dominates another if every component is at least as large and at least one is larger. Incomparable vectors indicate concurrent histories. Preserve or merge the conflicting values rather than assuming one supersedes the other. Metadata grows with the number of participants.

## Last-write-wins and lost updates

With a deterministic tie-breaker, replicas can converge by keeping the largest timestamp. Clock skew can make an older edit win, and even perfectly synchronized clocks cannot preserve both concurrent edits. Use last-write-wins only when losing one value is acceptable, such as a replaceable display preference. Use ledger entries for balances, explicit merge rules for sets and conflict handling for document edits.

## Message ordering boundaries

Partition order is append order, not necessarily business order or completion order. Concurrent producers, retries, parallel consumers, ownership changes and dead-letter replay can reorder effects. Guard the state transition at the destination.

## A late update after deletion

The authoritative history is creation at version 1, update at version 2, deletion at version 3. The timeline consumer receives them in this order:

1. `PostCreated(version=1)` creates an entry.
2. `PostDeleted(version=3)` hides it and retains a versioned tombstone.
3. `PostUpdated(version=2)` arrives late. Ignore it because the tombstone is newer.

An unconditional upsert would resurrect the post. Keep the deletion version through the replay window, verify visibility before display and reconcile derived entries with the authoritative post record.

Refer to [Deletion and Consistency](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/07-post-deletion-and-consistency.md).

## Cost of wider ordering

A shared order adds coordination and can create a hot writer. Serialize only the entities that require it. Use state machines, idempotency and reconciliation for work that spans independent sequences.
