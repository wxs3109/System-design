# From Item to Operation: running a saved definition

An Item identifies the asset, a Workload supplies the engine, and Capacity funds the work. An Operation binds all three for one logical run.

## Triggers and submission keys

| Trigger | Example | Idempotency key |
|---|---|---|
| User | Click Run, execute SQL | `initiator + item_id + client_request_id` |
| Schedule | Run Pipeline every day at 01:00 | `item_id + trigger_id + scheduled_time` |
| Upstream events | Refresh model after a table snapshot commits | `item_id + trigger_id + event_id` |
| Platform | Recovery, maintenance, or rebuild | `maintenance_request_id` |

The Operation Service enforces uniqueness on `(tenant_id, trigger_type, idempotency_key)` when it saves the snapshot. After authorization, a retry of the same request returns the existing Operation; reject reuse of the key with different inputs. A Worker retry creates a new Attempt, not a new Operation.

For a schedule, `scheduled_time` is the intended UTC instant, not the delivery time. Two triggers for the same Item at 01:00 must run independently; replaying one at 01:03 must not run it twice. For an event, `item_id` identifies the target and `event_id` stays the same on redelivery.

## What an Operation pins at submission

```text
Operation(
  operation_id, tenant_id, workspace_id, item_id,
  definition_version, workload_id, capacity_id,
  initiator, trigger_type, priority, state,
  submitted_at, idempotency_key
)
```

Pin the definition version, Capacity and initiator. A job waiting two hours still runs the intended version against the original budget. A snapshot records who requested the work, not permanent permission to run it. Check current authorization before dispatch and when granting data access.

## An admitted table write

After authenticating the request and authorizing the action, the Operation service saves the snapshot. This example follows the `ADMIT` path. Other [admission decisions](09-capacity-and-computing-units.md#admission-and-dispatch) do not grant an unrestricted lease.

```mermaid
sequenceDiagram
    participant O as Scheduler
    participant C as Capacity
    participant Q as Queue
    participant W as Worker
    participant D as Data plane
    O->>C: Request admission when ready
    C-->>O: ADMIT with reservation
    O->>Q: Enqueue via outbox
    Q->>W: Deliver work
    W->>O: Claim Attempt
    O-->>W: Lease and fencing token
    W->>D: Stage and commit output
    D-->>W: Snapshot ID
    W->>C: Report actual usage
    W->>O: Report Attempt and snapshot ID
    O->>D: Verify committed result
    D-->>O: Confirm Operation and snapshot
    O->>O: Record success
```

## One Operation, multiple Attempts

- **Operation `op-100`:** build today's sales table.
  - **Attempt 1:** worker A crashes before committing. Its lease expires.
  - **Attempt 2:** worker B gets a new lease and commits the table.

The user sees one run. Record both Attempts for diagnostics and meter their actual usage separately.

## Operation states

| State | Meaning and next step |
|---|---|
| `SUBMITTED` | The snapshot is durable. Check dependencies and request admission. A hard rejection ends in `FAILED` with a reason. |
| `QUEUED` | The Operation waits for admission, a retry slot or a worker. Only dispatch with a valid reservation. |
| `RUNNING` | A worker holds an Attempt lease. Retryable failures can return the Operation to the queue. |
| `CANCELLING` | Stop dispatch, request cancellation and resolve any concurrent commit before reporting a terminal state. |
| `CANCELLED` | Cancellation won before a successful commit. |
| `EXPIRED` | The deadline passed without a successful result. Fence outstanding writers before finalizing. |
| `FAILED` | A non-retryable error occurred or the retry budget ran out. |
| `SUCCEEDED` | The required result is confirmed. For a table write this means a committed snapshot. |

## Publishing output without exposing partial writes

1. Read the input snapshot and stage files under `staging/op-100/attempt-2/`.
2. Validate the files. At commit, check the current Attempt's fencing token and expected table version atomically with the update.
3. Publish the new snapshot pointer, Operation commit record and outbox entry together.
4. Return the snapshot ID. The outbox relay publishes `TableSnapshotCommitted` asynchronously.

The [data plane](../02-business-domain-design/07-data-and-query-plane-domain.md#write-and-commit) commits at most one snapshot per Operation for this table. If a reply is lost, look up the committed result before retrying. Success does not require waiting for event delivery.

## Interactive queries versus background jobs

A Report query usually reads data rather than publishing a snapshot. Give it a short deadline, bounded priority and prompt cancellation on disconnect. Track whether the requested result completed, not just whether execution started. Scope cached results to tenant, effective permissions, query and data version.

Background jobs can wait longer and retry from durable state. Both paths use the same permission and Capacity checks but separate queues.
