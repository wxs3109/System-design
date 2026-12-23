# Defining the Object and Scope of Consistency

## Consistency is not a global switch

Replace “the data must be consistent” with a testable promise: after operation $Y$ succeeds on object $X$, what must observer $Z$ see within time $T$? What happens if the service cannot honor that promise?

| Dimension | Question | Example |
|---|---|---|
| Object | Which record or relationship matters? | A seat for one performance |
| Invariant | What must never happen? | Two confirmed owners of that seat |
| Observer and order | Who must see which changes in what order? | Authors must see their own posts immediately. |
| Time and failure | How stale can a read be? What if the authority is unreachable? | A feed may lag by seconds; an uncertain payment stays pending. |

## Authoritative facts and derived data

### Source of truth

A ledger entry, seat reservation, permission grant or post deletion records a business fact. Protect it with constraints, conditional writes or transactions. Specify exactly when it becomes durable: an entry committed by a quorum is different from a request buffered in memory.

### Derived data

Search indexes, feed inboxes, like counts and analytical views can often update asynchronously. To call a view rebuildable, retain the source events or a way to scan the authoritative table. Track consumer progress and test backfill and validation.

### One feature can need several guarantees

- `Like(user_id, post_id)` is an authoritative relationship. A unique key prevents duplicate likes.
- The button must reflect the current user's successful action immediately: read-your-writes.
- `Post.like_count` is a derived total. Other readers can tolerate a few seconds of lag under an eventual consistency model with a freshness target.

## Choose guarantees by the cost of a violation

| Consequence | Example | Mechanism | If unavailable |
|---|---|---|---|
| Lost funds, overselling or unauthorized access | Ledger, inventory, ACL | Serialize decisions at the authority | Reject or defer without confirming |
| Visible regression | Edited profile | Minimum session version | Wait for a replica or read the primary |
| Temporary discrepancy | Like count | Eventual consistency | Recompute and repair |
| Stale but safe content | Cached description | Bounded cache lifetime | Invalidate or fetch from origin |

Coordination adds latency and can block operations. Eventual consistency shifts work to conflict resolution, user experience, monitoring and repair.

## State a testable invariant

- Booking: For `(show_id, seat_id)`, there is at most one valid `CONFIRMED` owner at any time.
- Payment: Debits equal credits in each currency. Reject requests that reuse a scoped idempotency key with a different payload.
- Quota: A tenant's unused reservations plus actual usage must not exceed its hard quota.
- Username: The normalized username is unique within the namespace.

Does the rule span one row, one shard, a tenant or every region? Colocate related writes where practical before proposing a distributed transaction.

## News Feed visibility and deletion

1. Commit the post and its outbox record in one transaction before reporting success.
2. Let the author read the new post immediately on their profile.
3. For ordinary authors, aim to deliver 99% of eligible inbox entries within ten seconds and 99.9% within 60 seconds.
4. If delivery fails, rebuild missing entries from the event log. The post still exists.
5. Write a versioned deletion marker to the authoritative store. Filter deleted posts on reads while cleaning caches and inboxes asynchronously. Retain the [tombstone](04-replication-quorum-and-conflict-handling.md#read-repair-anti-entropy-and-tombstones) until stale replicas and replay can no longer restore the post.

Compare [Post deletion and unfollowing](../../06-case-design/02-specific-application-system/03-news-feed/03-read-the-extended-version-news-feed/03-caching-replicas-and-consistency.md#post-deletion-and-unfollowing) and [Derived indexes](../../06-case-design/02-specific-application-system/03-news-feed/04-asynchronous-index-version-news-feed/02-outbox-events-and-derived-indexes.md#derived-index).

## Consistency worksheet

| Operation | Authority or derived view | Invariant | Normal visibility | During a partition | Recovery |
|---|---|---|---|---|---|
| Confirm a seat | Inventory shard | One owner per show and seat | Read committed ownership after confirmation | Refuse confirmation without authority | Check the order ID and committed hold before retrying |

Copy this template for each operation with a different guarantee:

```markdown
- Operation: <action and object>
- Authority or derived view: <store>
- Invariant: <forbidden state and scope>
- Normal visibility: <observer and time limit>
- During a partition: <what succeeds or waits>
- Recovery: <how to resolve an unknown result>
```
