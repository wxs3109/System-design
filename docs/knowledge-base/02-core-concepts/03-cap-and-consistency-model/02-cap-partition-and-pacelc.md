# CAP, Network Partitions and PACELC

## What CAP guarantees mean

Imagine two replicas that both serve requests but cannot exchange messages. A client writes a new value on one side. Can a reader on the other side always get a valid response **and** observe the completed write?

- **Consistency (C)** means linearizability: each operation appears to take effect at one instant between invocation and response, respecting real-time order. This is not the C in ACID.
- **Availability (A)** means every request to a non-failing node eventually receives a valid response under the operation's contract. Refusing service does not count. Unlike a latency SLO, this definition has no fixed deadline.
- **Partition tolerance (P)** means accounting for executions in which messages between groups of nodes can be lost indefinitely.

While communication is cut, the isolated reader cannot distinguish a successful remote write from no write. Returning its local value can violate linearizability. Waiting indefinitely or rejecting the read sacrifices availability. CAP rules out guaranteeing both for every such execution.

## When CAP matters

Ask what happens when replicas, clients and the authority for a shared record lose contact. This matters for inventory, leases, configuration and replicated storage across zones or regions. A timeout cannot reliably distinguish a failed peer from a slow or isolated one.

A single-process race, disk durability, transaction isolation on one copy and scaling a stateless HTTP tier are different problems. CAP does not decide how to solve them.

## Choose per operation, not per product

### Prefer consistency during a partition (CP)

A replica that cannot establish authority must wait or reject the operation. This protects seat ownership, ledger decisions, unique names, leader election and sensitive permission changes. A consensus-backed service may continue on the side with a quorum, but requests on the isolated side cannot all complete.

Show users what is known: confirmation unavailable, an existing operation still pending, or a read-only view. A pending response is not successful confirmation.

### Prefer availability during a partition (AP)

Allow disconnected replicas to serve requests and reconcile after communication resumes. This can suit offline drafts, cart edits, preferences and telemetry. Define how to reconcile concurrent writes: timestamp order can discard an edit, while a naive set union can restore a deleted item.

### Mix guarantees within a checkout

A store can serve stale descriptions and recommendations, allow offline edits and still revalidate prices and inventory at checkout. If it cannot reach the inventory authority, it must not confirm a sale based on the cached count.

## Why network partitions cannot be ignored

Starting with a single database can simplify coordination. It does not make the network reliable. If a distributed service stops serving during a partition, it has sacrificed availability, not eliminated the partition. State which links may fail and what each side can safely do.

## PACELC and normal-operation latency

PACELC adds a second question: **during a partition**, how do availability and consistency trade off? **Otherwise**, how much latency will the normal path pay for stronger consistency?

| Cross-region design | Normal path | Failure or visibility cost |
|---|---|---|
| Require remote acknowledgment | At least one remote round trip | Writes can stall if required replicas are unreachable. |
| Acknowledge locally and replicate asynchronously | Low local write latency | Remote reads may lag; failover may lose unreplicated writes. |
| Route a session to its home region | Easier to provide read-your-writes | Remote users pay extra latency; failover must preserve the session's minimum version. |

Replication timing alone does not establish a read guarantee. Specify which versions are committed and how a reader checks them.

## Worked partition decisions

### Ticket booking

For each show and seat, at most one order may own a confirmed reservation. Route the seat to an authoritative shard. Conditionally move it from `AVAILABLE` to `HELD`, then confirm only a matching, unexpired hold. During a partition, show a timestamped map if useful but do not invent a second owner. After recovery, resolve pending requests against the committed log.

### Shopping cart

Give each addition a unique ID. A removal can refer to the additions the client actually observed, so an old tablet cannot simply restore them by syncing its copy. Define how concurrent additions and quantity changes merge. Checkout is a separate authoritative operation.

### Configuration platform

Serialize publication in the control plane and assign each committed configuration a monotonic version. A disconnected data plane can continue using a validated last-known-good version within its safety window. Once that window expires, fail closed for sensitive rules. Compare the [control plane and data plane](../../06-case-design/01-common-basic-system/02-api-gateway/02-control-plane-and-data-plane.md) in the API Gateway case.

## Interview test

Name the object, authority, behavior on each side of a partition, user-visible result and recovery procedure. For a ticket, explain why a stale seat map can be useful while a stale confirmation is unacceptable.
