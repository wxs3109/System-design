# Operation and job scheduling domain

**What should run, when is it ready and when is a retry safe?**

The scheduler handles manual, scheduled and event triggers. It owns run snapshots, idempotency, dependencies, deadlines, queue placement, cancellation, retries and result references. It issues Attempt leases and tracks heartbeats. It delegates permission checks, compute budgets, physical placement and table commits to their owners.

## Authoritative records

```text
Trigger(tenant_id, trigger_id, item_id, type, specification, state)
Operation(
  tenant_id, operation_id, item_id, trigger_type, idempotency_key,
  definition_version, capacity_id, state
)
Dependency(tenant_id, operation_id, predecessor_id, condition)
Attempt(
  tenant_id, operation_id, attempt_id, worker_id, state,
  lease_until, fencing_token
)
RetryPolicy(tenant_id, operation_type, max_attempts, backoff, retryable_errors)
```

One Operation represents the user's request. Each execution, including a retry after a crash, has its own Attempt ID.

## Internal capabilities

| Component | Decision |
|---|---|
| Trigger service | Which event or scheduled instant creates a run? |
| Operation service | Which definition and budget are pinned? What is the current outcome? |
| Dependency scheduler | Have all required predecessor Operations completed successfully? |
| Queue router | Which cell, Workload and priority class should receive admitted work? |
| Attempt manager | Who holds the current lease? Is another Attempt safe? |
| Cancellation controller | How does a cancellation reach the runtime and fence new writes? |

## Scheduling and admission

Persist the run and resolve dependencies before requesting admission. The scheduler owns readiness, the Capacity manager owns the budget and the runtime selects physical resources.

```mermaid
flowchart TB
    C{Admission} -->|ADMIT| Q[Durable queue]
    C -->|DELAY| W[Wait with backoff]
    C -->|THROTTLE| T[Apply lower limit]
    C -->|REJECT| R[Fail with reason]
    W -->|before deadline| C
    T -->|reassess| C
    Q --> A[Lease Attempt]
    A --> X[Runtime]
```

Honor the deadline on every loop. A delayed request waits unchanged. A throttled request must respect the new rate or concurrency limit before resubmission. Only a current reservation permits dispatch.

## API examples

```http
POST /items/{itemId}/operations
GET /operations/{operationId}
POST /operations/{operationId}:cancel
POST /operations/{operationId}:retry
POST /items/{itemId}/triggers
POST /attempts/{attemptId}:heartbeat
POST /attempts/{attemptId}:complete
```

Follow the [submission key contract](../01-system-design-mainline/08-from-item-to-operation-define-how-to-become-a-run.md#triggers-and-submission-keys). Within a tenant and trigger type, use `item_id + trigger_id + scheduled_time` for a scheduled run and `item_id + trigger_id + event_id` for an event. Store the key with the Operation so a scheduler restart or redelivery finds the original run.

## Published and consumed events

**Publishes:**

- `OperationSubmitted`, `OperationReady`
- `OperationCancelRequested`
- `AttemptStarted`, `AttemptFinished`
- `OperationFinished` with terminal state `SUCCEEDED`, `FAILED`, `CANCELLED` or `EXPIRED`. The Capacity manager releases the reservation and the credential broker retires the grant. An `AttemptFinished` may still be followed by a retry.

**Consumes:**

- `ItemDefinitionChanged`, `ItemDeleting`, `ItemRestored`
- `TableSnapshotCommitted` from the data plane for snapshot-based triggers
- `CapacityAdmissionDecided` with `ADMIT`, `DELAY`, `THROTTLE` or `REJECT`
- `WorkloadExecutionReported` from the Workload Runtime

The scheduler validates the Attempt and fencing token before recording an outcome. A worker's success message alone is not proof of a committed result.

## How domains collaborate

| Domain | Responsibility |
|---|---|
| Access | Authorize submission and recheck current permissions at dispatch. |
| Asset | Supply the Item and immutable definition version. |
| Capacity | Return `ADMIT`, `DELAY`, `THROTTLE` or `REJECT` for ready work. |
| Workload | Execute the Attempt and report progress, output and error category. |
| Connection | Exchange execution context for scoped, short-lived credentials. |
| Data plane | Confirm a table commit before the scheduler marks that write `SUCCEEDED`. |

## When to split this service

- Extract trigger processing when schedule scans or event bursts overwhelm dispatch.
- Separate a read model when status queries greatly outnumber state transitions.
- Deploy lease management independently when worker heartbeats dominate writes.
- Extract workflow orchestration for complex dependency graphs. Keep single jobs on the simpler path.
