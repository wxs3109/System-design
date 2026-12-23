# Consistency Models and Session Guarantees

A consistency model specifies which read and write histories are allowed under concurrency and failure. Describe the behavior a client can observe rather than promising “strong” or “weak” consistency.

## What each consistency model promises

| Model | Guarantee | What a reader may see | Examples |
|---|---|---|---|
| Linearizability | Operations appear atomic and respect real-time order. | A completed write is visible to a later read unless superseded. | Locks, leader election, inventory ownership |
| Sequential consistency | One total order preserves each client’s program order, not necessarily real-time order. | A different client may read the old value after a write completes. | Shared state without real-time requirements |
| Causal consistency | Causally related operations become visible in order. | Replies follow their parent posts; unrelated posts can appear in different orders. | Collaboration and messaging |
| Consistent prefix | Reads reflect a prefix of an ordered history. | A reader may lag but cannot see step 3 without step 2. | Replicated logs |
| Eventual consistency | After writes stop and communication and repair resume, replicas converge. | Readers can temporarily see different versions. | Search indexes, counts and feed views |

Specify what clients can observe and which configuration and read path provide that guarantee. Different products can use the same label for different behavior.

## Linearizability for coordination

Suppose `set(x=1)` completes before another client invokes `get(x)`. With no intervening writes, that read must return 1. The object behaves as if it had one current copy.

This guarantee is useful when a decision depends on the latest state:

- Claiming a task with compare-and-set;
- Electing a leader and allocating fencing tokens;
- Ownership of unique resources;
- Claiming the final inventory unit;
- Checking current permissions after a revocation.

Coordination adds latency and can make some operations unavailable during partitions. A lagging follower cannot serve arbitrary linearizable reads. Even a leader must establish current authority and apply committed changes before answering.

## Sequential consistency versus linearizability

Sequential consistency requires one total order that respects each client’s program order. It need not preserve real-time order across clients. A read on another device can appear before an already completed write.

For immediate visibility on every device, require linearizable reads. A shared minimum-version token can provide the narrower read-your-writes guarantee across devices that carry it.

## Causal consistency across related events

If a process observes A and then performs B, A happens before B. The relation also includes local program order and transitive dependencies. Examples:

- Send a post first, then reply to this post;
- Join the group chat first, then send messages in the group;
- Upload the file version first, then comment on this version.

A reader who observes a reply must also be able to observe its parent in the causal history. Unrelated posts need not appear in the same order everywhere. Preserving those dependencies does not require one global sequence.

Carry a dependency token or version vector and delay a dependent read until the required versions are available. This adds metadata and can introduce waits across shards or after offline work.

## Eventual consistency and convergence

Specify four things beyond the model name:

1. **Convergence conditions:** writes stop, communication resumes and all updates are eventually delivered and resolved.
2. **Freshness target:** for example, 99% of eligible feed entries for ordinary authors appear within ten seconds and 99.9% within 60 seconds. This is an additional SLO, not a consequence of eventual consistency.
3. **Conflict rules:** choose a version, merge operations, use a conflict-free replicated data type (CRDT) or escalate to manual review.
4. **Repair:** compare replicas, replay missed events or rebuild from a snapshot. Verify the result and investigate dead letters.

Decide which temporary anomalies are acceptable. A count can lag; a deleted private post must stay hidden even if a stale index still returns it.

## Session guarantees

A user may need progress within one session without requiring all clients to observe every write immediately.

### Read-Your-Writes

After updating their avatar, a user must see that version or a later one on subsequent reads in the same session.

Implementation options:

- Read from the current authoritative primary until the replica has caught up;
- Return the commit position and require the next read to meet that minimum;
- If the local replica lags, wait, route to an authoritative copy or use a session overlay that includes the write;
- Use affinity for locality, but verify the version after rerouting or failover.

### Monotonic Reads

Once a session sees version 10, it cannot go back to version 8. Carry `min_version=10` to the next replica. If it has not caught up, wait or read from a copy that meets the minimum.

### Monotonic Writes

Apply a session’s writes in their specified order. Use an ordered queue or sequence numbers. If a later delta depends on a missing earlier write, wait for the gap to close rather than dropping the prerequisite.

### Writes-follow-reads

A comment based on document version 12 must follow that version in the update history. Carry version 12 as a dependency and route the write to a replica that can enforce it.

## Example: Cross-region profiles

A user changes their nickname. The home region commits version `v42` and returns `consistency_token=v42`. The next profile read includes this token:

1. If the local copy has reached `v42`, read the local copy directly;
2. Otherwise, wait briefly within the remaining budget;
3. If the budget expires, read from the home region or fail explicitly rather than returning `v41`;
4. Other readers without the token may use a stale copy if the contract permits it.

This gives the author read-your-writes without routing every visitor across regions.

## Deletions and permission revocations

Delayed publication is often tolerable. Exposing a deleted object or a revoked permission may not be. Protect reads during propagation:

- Retain a versioned tombstone until delayed replication, offline clients and replay can no longer restore the deleted value;
- Check authoritative visibility and revocation state before returning derived data;
- Fail closed when authorization cannot be verified. Combine active invalidation with a short cache lifetime;
- Propagate deletions idempotently and scan for stale copies;
- Reject updates older than the tombstone, even during repair.

The News Feed case [Deletion and Consistency](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/07-post-deletion-and-consistency.md#delete-process) shows why a stale result after deletion can be more serious than a delayed new post.

## Choosing a consistency guarantee

- For exclusive ownership, combine a linearizable decision with a conditional write.
- For dependent events that need no shared order across unrelated actions, consider causal consistency.
- To prevent regression for one user, consider session guarantees.
- For a rebuildable view that tolerates lag, use eventual consistency with measurable freshness and repair.

Specify the guarantee separately for each operation and read path.
