# How to use core concepts

Start with the action a user wants to complete. Before choosing a database or broker, explain what can go wrong and which guarantees the user needs.

## Six-step decision-making method

Start with an action, define its invariant and success criteria, estimate load, choose guarantees, match mechanisms to pressures and test failure recovery.

### Choose a business action

For News Feed, pick one path:

- Publish a post.
- Open the home feed.
- Delete a post.
- Follow or unfollow an author.

Each action has different correctness and latency requirements. “Eventually consistent” is not a sufficient contract.

### Define invariants and success

| Action | Invariant | What does API success mean? |
|---|---|---|
| Publish a post | At most one post per publishing intent | The post and outbox row are durable. Distribution can finish later. |
| Reserve a seat | A seat has at most one valid holder | The inventory authority committed the hold. |
| Pay | One charge per business intent | A confirmed charge is durable. An unknown outcome is not a successful charge. |
| Delete a post | A deleted post must not reappear | The authority records the deletion. Reads enforce it while derived copies are removed. |
| Data job | Only one attempt can publish a result | The output snapshot committed atomically. |

Invariants determine whether conditional writes, transactions, idempotency keys, state machines, or stronger consistency are required.

### Define load and service objectives

Define at least the following:

- Peak QPS, concurrency and data volume;
- p50, p95 and p99 latency;
- Availability and freshness targets;
- Recovery point and recovery time objectives (RPO and RTO);
- Traffic skew and hot keys.

Use these targets to compare the costs and benefits of asynchronous replication, caching, queueing and cross-region deployment.

### Choose visibility and failure guarantees

Ask in turn:

1. Must the caller receive the final result immediately?
2. Which work can finish later and how long may it lag?
3. Who must immediately see a successful write?
4. During a partition, which operations can use stale data or accept mergeable writes?
5. Which system owns the authoritative state?
6. Does contention affect one object, a partition or several services?

Determine the semantics first, then select the database and middleware.

### Match each mechanism to a problem

| Mechanism | Problem solved | Not automatically solved |
|---|---|---|
| Cache | Reduce read latency and backend load | Authoritative consistency, data durability |
| Queue | Buffer bursts and decouple workers from producers | Idempotent consumption or business correctness |
| Replica | Read scaling or redundancy | Backups, zero data loss or safe automatic failover |
| Shard | Distribute data and work beyond one node's capacity | Hotspots or cross-shard transactions |
| Retry | Recover from transient failures | Duplicate effects or permanent errors |
| Circuit breaker | Stop repeated calls to a failing dependency | A safe fallback for users |
| Distributed lock | Serialize access among cooperating holders | Protection against stale writes without fencing |
| Outbox | Commit business changes and event intent atomically | Exactly-once consumption |

### Test each failure boundary

Ask hop by hop along the write path and read path:

- After the request times out, is the result a failure or unknown?
- What happens if messages are lost, duplicated, out of order, or backlogged?
- If a worker crashes halfway through, is partial output visible?
- During a partition, which replicas can serve reads and which can commit writes?
- Can you rebuild lost caches, search indexes and lineage data?
- How much data could a regional outage lose, and how long would recovery take?
- Could rollback, replay or reconciliation overwhelm live traffic?

## News Feed: when to defer distribution

### Why synchronous distribution is expensive

Suppose an author has a million followers. If the publishing API waits for every feed entry, its latency depends on the slowest shard. Bursts hit the feed store directly and a timeout can trigger duplicate work.

### Redefine success

**Accepted** means the post and outbox record committed in one transaction. It does not mean every follower's feed has changed. If the product allows a few seconds of delay, a relay can publish the event and workers can distribute it asynchronously:

```mermaid
flowchart LR
    D[Post and outbox] --> R[Relay] --> Q[Queue] --> W[Workers] --> S[Feed store]
```

### New obligations after deferring distribution

- Enforce `UNIQUE(user_id, post_id)` to tolerate redelivery.
- Consider read-time merging for high-follower accounts.
- Measure queue lag and end-to-end freshness separately.
- Replay dead-lettered work and reconcile silent omissions.
- Enforce deletion at the authority before cleaning derived copies.

For the complete case, see [News Feed Evolution](../06-case-design/02-specific-application-system/03-news-feed/README.md#how-the-nine-versions-build-on-each-other).

## Ticket booking: when CAP matters

Two regions can normally coordinate sales of the last seat. If they lose contact, neither can tell whether the other sold it. Both cannot independently promise that seat and still guarantee a single owner.

| Operation | During a partition | Reason |
|---|---|---|
| Search performances | Allow stale results | Discovery is not a purchase. |
| View the seat map | Display a timestamped snapshot | Availability is subject to confirmation. |
| Reserve a seat | Reject unless the authority can confirm the hold | Prevent overselling. |
| Send a notification | Defer and retry safely | A delayed receipt need not cancel the booking. |

For the case, see [Ticket Booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md).

## Explaining a design choice in an interview

State the invariant, what success means, which work can wait and why the load makes that trade-off worthwhile. Name the new failure mode, a test and a recovery procedure.

> Each publishing request creates at most one post. Commit the post and outbox row before responding. Give workers ten seconds to distribute it rather than waiting for a million writes. Test redelivery against the feed's unique key, measure visibility delay and reconcile missing entries after a worker outage.

## Concepts, components and cases

- Core concepts explain why a trade-off is necessary and what it guarantees.
- [Infrastructure Components](../04-Infrastructure-Components/README.md) covers load balancers, caches, queues and storage.
- [Case Design](../06-case-design/README.md) applies them to feeds, payments, video streaming and multi-tenant platforms.
