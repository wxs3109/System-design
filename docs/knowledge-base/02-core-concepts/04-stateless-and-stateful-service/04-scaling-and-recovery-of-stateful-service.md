# Scaling and Recovering Stateful Services

Databases, brokers, stream processors and schedulers need explicit rules for ownership, replication, migration and recovery.

## When state belongs with a worker

Local ownership can reduce data movement, maintain per-key order and serialize competing writes. Route by `conversation_id` to assign a sequence within one conversation, or by `(show_id, seat_id)` to serialize claims on a seat. The costs are a throughput limit on hot partitions and a protocol for changing owners.

## Partition metadata

| Record | Purpose |
|---|---|
| Partition ID and routing version | Locate the partition and detect stale routes |
| Owner and fencing epoch | Decide whose writes are valid |
| Replica membership and commit position | Locate recoverable committed data |
| Snapshot, log and checkpoint | Reconstruct state and resume work |

An owner directory alone cannot stop an isolated worker from writing. The protected store must reject stale epochs atomically with each write.

## What replication protects

Specify which replicas must acknowledge a write, how far reads may lag, how to fence the old leader and where to recover an accidental deletion. Synchronous replication across failure domains can reduce data loss but increases latency and can block writes. With asynchronous replication, failover can lose acknowledged writes that have not reached the promoted replica. **Replication is not backup:** a mistaken deletion can propagate to every replica.

## Recovery protocol

1. Establish loss of authority through the lease or consensus protocol, not a single missed heartbeat.
2. Fence the former owner and establish the new epoch at the protected store.
3. Load a verified snapshot and replay the durable log to the committed position.
4. Validate state, dependencies and routing versions before admitting traffic.
5. Resume eligible traffic, then drain backlog within downstream capacity limits.

Frequent checkpoints add write overhead. Sparse checkpoints increase replay time. Measure both under realistic failure conditions against the recovery time objective.

## Job scheduler: safe execution attempts

1. The API persists the operation before acknowledging it.
2. The scheduler assigns a lease and a fencing token to an attempt.
3. A worker executes and periodically checkpoints progress.
4. The commit store accepts only a current token and atomically records one winning result.

Lease expiry allows reassignment; fencing rejects late writes. Neither prevents a duplicate external effect unless the destination enforces an appropriate guard. Resolve an uncertain commit before starting another attempt.

## Control plane and data plane

Stateless control-plane APIs can manage durable platform metadata. The data plane keeps query execution, shuffle data and partition caches near workers. Separate scaling limits the impact of failures, but calls can still repeat. Make operations queryable, callbacks idempotent and lifecycle changes conditional on durable state. See [Platform Infrastructure](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/05-infrastructure.md).
