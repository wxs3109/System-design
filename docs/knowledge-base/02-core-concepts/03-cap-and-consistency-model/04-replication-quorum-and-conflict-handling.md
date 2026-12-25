# Replication, Quorums and Conflict Resolution

The last lesson described what readers may see. This one shows how copies are made, and what goes wrong when one of them fails.

## Single-Leader Replication

One replica, the **leader**, accepts all writes and sends them to its **followers** in order. That gives one place to check conditions and unique keys. The question is when the leader may answer "saved".

Here the leader has three followers. Their confirmations arrive after 2 ms (same city), 30 ms (another city) and 120 ms (another continent).

### Synchronous Replication

The leader waits for the followers that it *requires*:

| Required followers | Wait | What it costs |
|---|---:|---|
| Any one | 2 ms | A disaster in this city can destroy both copies |
| Any two | 30 ms | Writes stop when two followers are unreachable |
| All three | 120 ms | Writes stop when any one is unreachable |

The write waits for the slowest *required* follower, not for the slowest one. After a failure, a replica that has every confirmed write must become the new leader. Otherwise the waiting was useless.

Ask also what "confirmed" means: received, written to disk, or already visible to readers?

### Asynchronous Replication

The leader answers after its own save, and the followers catch up. Writes are fast, but the followers lag. Suppose that the leader is destroyed when no follower has the last 0.4 seconds. At 500 writes/s, about 200 confirmed writes are gone. On a bad day the lag, and so the loss, can be much larger.

Until a follower catches up, it also returns old data. For [read-your-writes](03-consistency-model-and-session-guarantee.md#read-your-writes), send the read to the leader or wait for the required version.

### Fencing after leader election

An old leader may not know that it was replaced:

| Time | Server A | Server B | Storage accepts |
|---|---|---|---|
| 10:00:00 | Leader with number 7 | | 7 or higher |
| 10:00:05 | Freezes | | 7 or higher |
| 10:00:20 | | Becomes leader with number 8 and registers it | 8 or higher |
| 10:00:35 | Wakes up and writes with number 7 | | Refuses the write |

The number is called an **epoch** or **fencing token**. The storage must check it and save the write in one step. Heartbeats and locks alone do not help: a frozen server cannot notice that its time has passed.

## Leaderless replication and quorum intersection

Without a leader, the client writes to several replicas and reads from several. Let $N$ be the number of replicas, $W$ the confirmations that a write needs, and $R$ the number of different replicas that must *answer* a read. If the set of replicas is fixed, each read gets an answer from at least one replica that took part in the last successful write when:

$$
R + W > N
$$

With $N=3$, $W=2$ and $R=2$, version 5 may be stored like this:

| Replica 1 | Replica 2 | Replica 3 |
|---|---|---|
| version 5 | version 5 | version 4 |

Any two replicas include at least one with version 5. A read of 2 and 3 gets both versions and takes the newer one.

$W$ and $R$ decide what still works when replicas fail:

| $W$ | $R$ | Writes survive | Reads survive | Overlap |
|---:|---:|---|---|---|
| 2 | 2 | 1 failure | 1 failure | Yes |
| 3 | 1 | 0 failures | 2 failures | Yes |
| 1 | 1 | 2 failures | 2 failures | No. A read can miss the write |

Two *writes* must also meet, or both can succeed without noticing each other. That requires:

$$
2W > N
$$

## Why quorum intersection does not imply linearizability

Overlap says only that the two groups share a replica. It does not say that everybody agrees on what is newest. Take the same three replicas. A write of version 5 has reached only replica 1 and is still running:

1. Reader A asks replicas 1 and 2, and gets version 5.
2. Later, reader B asks replicas 2 and 3, and gets version 4.

B read after A but sees older data. Linearizability forbids that. A repair is possible: A first copies version 5 to a second replica, and only then returns it.

For decisions such as "who owns the seat", use a system with a leader chosen by a majority.

## Resolving an unknown write outcome

A write needs two confirmations, but the client gets one and then a timeout. Perhaps only one replica saved it. Perhaps two did, and one reply was lost. The client cannot know.

So "timeout" does not mean "failed". Give the write a key, show "pending", and ask for the result with the same key. Never send a payment again under a new key.

## Conflict detection

Ana and Ben edit the same note. To avoid losing an edit, the system must first *notice* the conflict.

### Monotonic versions and log positions

With one leader, a counter is enough. Both read version 5. Ana saves with "I changed version 5", and the note becomes version 6. Ben also saves with "I changed version 5". The leader sees that the note is at 6 and refuses. Ben gets the new text and decides what to do.

### Version Vector

With two independent replicas, one counter is not enough: both could create a "version 6". So each version carries one counter per replica, written here as [East, West]:

| Two versions | Meaning |
|---|---|
| [2, 1] and [3, 1] | The second one knows everything in the first. It is simply newer |
| [3, 1] and [2, 2] | Each has a change that the other has not seen. This is a conflict |

One version is newer if none of its counters is lower and at least one is higher. If all are equal, it is the same version. If each has a higher counter somewhere, keep both until somebody or some rule resolves them.

### Physical timestamp and LWW

**Last write wins** (LWW) keeps the version with the highest time. It is simple, but it never reports a conflict. It throws one edit away.

It also believes the clocks. Ana's phone is ten minutes ahead. She edits at 10:00, and the edit is stamped 10:10. Ben edits at 10:05 with a correct clock. Ben's edit is later, but it loses. So does every edit that is stamped before 10:10.

## Choosing a conflict resolution strategy

Ask what a lost edit would cost:

| Strategy | Use it for | Watch out for |
|---|---|---|
| Refuse the second write | Stock, documents with one owner | Somebody must retry or decide |
| Merge by a business rule | Carts, calendars | Removals and repeated operations need a rule |
| Data types that merge by themselves (CRDT) | Counters, sets, shared text | Extra data. The result may not fit the business: two people can still take the last item |
| Last write wins | Settings such as a theme | Silent loss, wrong clocks |
| Ask a person | Rare and valuable conflicts | Delay and work |

The [cart example](02-cap-partition-and-pacelc.md#shopping-cart) shows a merge by a business rule.

## Read repair, anti-entropy and tombstones

Replica 3 is switched off for an hour. Meanwhile an address is changed and an order is deleted. How does replica 3 catch up?

- **Hinted handoff:** another replica keeps the missed updates and delivers them afterwards. If that replica loses them, this way fails, and one of the next two must find the difference.
- **Read repair:** a read notices that replica 3 is behind and corrects this one record. Records that nobody reads stay old.
- **Anti-entropy:** a background job compares the replicas and repairs all differences. It is thorough but slow.

The deleted order is the difficult part. If replicas 1 and 2 had simply removed it, the comparison would find an order that only replica 3 has, and copy it *back*. So a deletion leaves a **tombstone**, a marker with a version that says "deleted". It spreads like any other update.

Tombstones cannot stay for ever. Suppose that they are removed after ten days. Then a replica that was away for twelve days must not simply rejoin, because it may still have records whose tombstones are gone. Delete its data and copy everything again.

## Membership changes and disaster recovery

Three replicas A, B and C become five by adding D and E. If each one switches to the new list at its own time, two majorities can exist at once: A and B are two of three in the old list, and C, D and E are three of five in the new one. Each group can accept a different write. So a safe system needs a majority of *both* lists during the change. Do not edit the lists by hand.

Before you restore a backup, stop the old writers. Otherwise old and new data mix.

## Replication design checklist

- Which replicas confirm a write, and which answer reads?
- Who notices a conflict, and which rule resolves it?
- What stops an old leader?
