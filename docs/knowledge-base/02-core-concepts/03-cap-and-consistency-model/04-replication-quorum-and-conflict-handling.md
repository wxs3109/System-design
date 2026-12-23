# Replication, Quorums and Conflict Resolution

A consistency model tells clients what to expect. A replication protocol must deliver that behavior even when leaders change, replicas disagree or a write times out.

## Single-Leader Replication

A leader orders writes and replicates them to followers. This gives conditional writes, unique constraints and transactions a common point of coordination.

### Synchronous Replication

The leader waits for acknowledgments from the required replicas before reporting success. Specify whether each acknowledgment means receipt, durable logging or application.

- Benefit: durable copies in independent failure domains can reduce data loss when the leader fails, provided failover preserves committed writes.
- Cost: latency depends on the slowest **required** acknowledgment, not necessarily the slowest replica. Writes stall if the required set cannot respond.

### Asynchronous Replication

The leader acknowledges a local commit. Followers catch up in the background.

- Benefit: low local write latency without waiting for remote replicas.
- Cost: follower reads can be stale. Promoting a lagging follower can lose acknowledged writes and create divergent histories.

For read-your-writes, return a commit position and wait for a follower to reach it or read from the authoritative leader.

### Fencing after leader election

An isolated former leader might still reach storage. Before admitting new writes, establish a higher epoch at the protected resource. Compare the token and apply the write atomically; reject older epochs even if the old process resumes after a pause.

Heartbeats and lock acquisition alone cannot stop a paused process from using expired authority.

## Leaderless replication and quorum intersection

Suppose the number of replicas is $N$, a write requires $W$ replicas to confirm, and a read query requires $R$ replicas. Common intersection conditions are:

$$
R + W > N
$$

With a fixed replica set, every such read set intersects every successful write set. To make any two **write** quorums intersect, require:

$$
2W > N
$$

With $N=3$, $W=2$ and $R=2$, reads and writes can each tolerate one unreachable replica. Every read quorum intersects every write quorum. Changing to $W=3$ and $R=1$ lets a read wait for only one response, but any unreachable replica blocks writes.

Adjusting quorum sizes trades latency and availability against replication and read coverage:

- Larger $W$ requires more replicas to acknowledge each write and leaves less room for failures;
- Larger $R$ checks more copies but can increase read latency and block reads during an outage;
- Small $R$ and $W$ can improve latency and availability but may leave read and write sets disjoint.

## Why quorum intersection does not imply linearizability

Intersection alone does not select a valid value. Ask:

- How are concurrent writes ordered or merged?
- How does the reader distinguish causally related versions from concurrent versions?
- If a sloppy quorum counts temporary substitutes, do the read and write sets still intersect?
- During a membership change, which replica set does each request use?
- Can a retry of a partially acknowledged write create a second effect?
- Can a lagging replica serve a read alone while repair is pending?
- Can clock skew make last-write-wins discard a causally later edit?

A linearizable protocol must order updates, handle incomplete writes and return a valid committed value. A consensus-backed leader with a safe read protocol is one approach. Quorum sizes alone do not specify such a protocol.

## Resolving an unknown write outcome

A client that times out waiting for $W$ acknowledgments cannot distinguish these outcomes:

- No replica received the write;
- Some replicas accepted the write, but fewer than the required number acknowledged it;
- The write committed but the acknowledgment was lost.

Give important writes a stable idempotency key and a status endpoint. An unresolved payment remains `PENDING` or `UNKNOWN`. Query the original operation rather than creating a second payment.

## Conflict detection

### Monotonic versions and log positions

A leader can assign a monotonic version or log position within one history. Check `expected_version` on writes and select a committed version on reads. Local integers from independent writers are not necessarily comparable.

### Version Vector

A version vector records one counter per participant. For two distinct versions:

- If B dominates A component by component, with at least one greater counter, B descends from A;
- If neither vector dominates the other and they differ, preserve both concurrent versions until a merge rule resolves them.

Metadata grows with the participant set. Manage replica identities and retain enough history to compare versions safely.

### Physical timestamp and LWW

Last-Write-Wins is simple, but "last" is usually just "maximum timestamp":

- Client clocks can drift;
- An incorrect future timestamp may suppress all subsequent normal writes for a long time;
- Of two valuable concurrent edits, one may be silently discarded.

Use last-write-wins for replaceable preferences where losing a concurrent edit is acceptable. For balances, carts and document edits, preserve the operations or resolve conflicts explicitly.

## Choosing a conflict resolution strategy

| Strategy | Applicability | Key Risks |
|---|---|---|
| Optimistic concurrency control | Document edits and inventory updates | Conflicts may require retries or a user decision |
| Merge by business rules | Carts, calendars and workflows | Define how to handle deletions, duplicates and operations whose order matters |
| CRDT | Counters, collections, collaborative data | State/metadata overhead, business semantics may not naturally match |
| LWW | Replaceable preferences | Clock skew and silent loss of edits |
| Manual review | Rare, high-value conflicts | Delay and operational cost |

Merging cart contents by set union can restore an item deleted on a phone when an offline tablet reconnects. Instead, give each addition a unique ID. Remove the IDs the client observed and preserve concurrent additions under an explicit merge policy. Revalidate inventory at checkout.

## Read repair, anti-entropy and tombstones

- **Read repair:** reconcile versions while serving a read and write the resolved value back to stale replicas. Unread keys remain untouched.
- **Hinted handoff:** hold an update temporarily for an unreachable replica, then deliver it after recovery. Counting substitutes toward a sloppy quorum changes the intersection assumptions.
- **Anti-entropy:** compare replica digests in the background and repair differences, including rarely read keys.
- **Tombstone:** retain a versioned deletion marker until stale replicas and replay cannot restore the old value. Rebuild replicas that were offline beyond this safety window.

Monitor repair backlog, version gaps, oldest hint age, tombstone count and replication lag.

## Membership changes and disaster recovery

During membership changes, prevent old and new configurations from independently committing conflicting writes. One approach uses a joint phase requiring majorities of both configurations. Simply overlapping the membership lists is not enough.

Restoring an older snapshot can also restore obsolete state. Fence pre-restore writers, invalidate stale caches and align consumer offsets with the recovered database. Guard replay with versions and idempotency keys; an epoch alone cannot correct old data.

## Replication design checklist

Check the replication protocol against these questions:

- How many replicas must acknowledge a write, and in which failure domains?
- Where do the reads come from, and what is the maximum allowable lag?
- After a write timeout, how can the client check status and retry safely?
- How does the system detect and resolve concurrent writes?
- How do leader epochs and membership changes prevent split brain?
- Can a stale replica return after tombstone expiry? If so, how is it rebuilt?
- Which metrics and drills verify anti-entropy, backfill and recovery?

Quorum arithmetic is a starting point. The protocol must also specify what happens during failures.
