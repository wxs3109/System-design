# From Item to Operation: define how to become a run

Item is a static definition, Workload is the execution capability, and Capacity is the computing budget. Operation connects the three.

## 1. Who will create Operation

| Trigger | Example | Source of idempotent keys |
|---|---|---|
| User | Click Run, execute SQL | `initiator + item_id + client_request_id` |
| Schedule | Run Pipeline every day at 01:00 | `item_id + trigger_id + scheduled_time` |
| Upstream events | Refresh model after a table snapshot commits | `item_id + trigger_id + event_id` |
| Platform | Recovery, maintenance, or rebuild | `maintenance_request_id` |

The Operation Service enforces uniqueness on `(tenant_id, trigger_type, idempotency_key)` when it saves the snapshot. After authorization, a retry of the same request returns the existing Operation; reject reuse of the key with different inputs. A Worker retry creates a new Attempt, not a new Operation.

For a schedule, `scheduled_time` is the intended UTC instant, not the delivery time. Two triggers for the same Item at 01:00 must run independently; replaying one at 01:03 must not run it twice. For an event, `item_id` identifies the target and `event_id` stays the same on redelivery.

## 2. Minimal snapshot of Operation

```text
Operation(
  operation_id, tenant_id, workspace_id, item_id,
  definition_version, workload_id, capacity_id,
  initiator, trigger_type, priority, state,
  submitted_at, idempotency_key
)
```

Among them, `tenant_id`, `definition_version`, `capacity_id` and permission context are solidified upon submission. This way after a task is queued for two hours, the platform still knows which version it should execute, who paid for it, and what access is allowed. Sensitive operations need to be rechecked to see if they have been revoked before they are actually run.

## 3. Complete running link

```mermaid
sequenceDiagram
    participant T as Trigger / User
    participant O as Operation Service
    participant A as Authorization
    participant C as Capacity Manager
    participant Q as Durable Queue
    participant W as Workload Worker
    participant D as Data Storage

    T->>O: Run item + idempotency key
    O->>A: Check Run and Data permissions
    A-->>O: Execution context
    O->>O: Save SUBMITTED snapshot, then mark QUEUED when ready
    O->>C: Request admission
    C-->>O: CapacityAdmissionDecided (ADMIT)
    O->>Q: Enqueue by class and workload
    Q->>W: Lease operation
    W->>D: Read inputs, stage outputs and commit snapshot
    W->>C: RuntimeUsageReported
    W->>O: WorkloadExecutionReported with snapshot ID
    O-->>T: SUCCEEDED / FAILED
```

Operation Service manages the status; Capacity Manager manages "whether the resource can be used now"; Workload Worker manages "how to execute it specifically". The three responsibilities cannot be mixed into one service.

## 4. Operation, Attempt and Worker

```text
Operation op-100: a logical operation that the user wants to complete
├── Attempt 1: Worker A crashes
└── Attempt 2: Worker B retries successfully
```

What the user sees is one Operation, while the platform records multiple Attempts internally. Otherwise, retrying will generate multiple unrelated running records, and the time consumption and Compute Units cannot be correctly summarized.

## 5. State machine

```text
SUBMITTED -> QUEUED -> RUNNING -> SUCCEEDED
                |          |
                |          +----> FAILED
                |          +----> CANCELLING -> CANCELLED
                +---------------> EXPIRED
```

- `SUBMITTED`: The request and snapshot have been persisted.
- `QUEUED`: Wait for Capacity and Worker.
- `RUNNING`: An Attempt holds a Lease.
- `SUCCEEDED`: The output has finished committing, not just the code stopped running.
- `FAILED`: The retry policy was exhausted or a non-retryable error was encountered.
- `EXPIRED`: The interactive request has been waiting for too long and there is no value in continuing the execution.

## 6. Output cannot directly cover formal data

The background job may crash halfway through. The safe approach is:

```text
Read old version
-> Write to staging/op-100/attempt-2/
-> Verify output and check the current Attempt's fencing token at commit
-> Atomically update current_snapshot_id and record the event in the outbox
-> Publish TableSnapshotCommitted from the outbox
```

The [data plane](../02-business-domain-design/07-data-and-query-plane-domain.md) commits at most one snapshot per Operation for this table. A retry after a lost reply returns the committed snapshot. Only then can the Operation Service mark the run `SUCCEEDED`; it need not wait for event delivery.

## 7. What is the difference between interactive Query

Opening a Report also produces an Operation, but it usually:

- higher priority;
- Has a shorter deadline;
- When the client is disconnected, it should be canceled as soon as possible;
- Mainly reads data and does not produce long-term output;
- Allow result caching, but the Cache Key must contain Tenant, permissions and data version.

This explains why backend Pipeline and Report Query share a platform governance model but require different queues and execution strategies.
