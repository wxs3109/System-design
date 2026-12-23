# Capacity and resource governance domain

**How much compute can a tenant use, which Operations can start now and what did they consume?**

Capacity is a logical budget, not a machine or worker pool. This domain owns assignments, quotas, reservations, fairness across traffic classes, debt and usage accounting. It does not resolve job dependencies, edit Items, execute queries or place workers on machines.

## Authoritative records

```text
Capacity(tenant_id, capacity_id, sku, total_units, state)
CapacityAssignment(tenant_id, capacity_id, workspace_id, effective_at)
Quota(tenant_id, capacity_id, dimension, limit, window)
Reservation(
  tenant_id, operation_id, capacity_id, estimated_cu_seconds, expires_at
)
UsageEvent(
  tenant_id, operation_id, attempt_id, sequence_number,
  workload_id, quantity, schema_version
)
UsageLedger(tenant_id, capacity_id, operation_id, consumed_cu_seconds, period)
```

Configuration and the usage ledger are authoritative. Real-time utilization charts and leaderboards are derived views.

## Internal capabilities

| Component | Decision |
|---|---|
| Capacity service | Which budget is assigned to this Workspace? |
| Admission controller | May this Operation proceed now? |
| Fairness controller | How do queues share concurrency and budget? |
| Reservation manager | How much unexpired budget is already reserved? |
| Usage meter | Which versioned rule converts runtime samples to CU-seconds? |
| Usage ledger | How much did each Operation consume in this period? |

## Admission decisions

| Decision | Scheduler action |
|---|---|
| `ADMIT` | Use the short-lived reservation to queue and dispatch work. |
| `DELAY` | Wait for budget and retry before the deadline. |
| `THROTTLE` | Reduce concurrency or rate and request admission under the lower limit. |
| `REJECT` | End this request with a reason, such as a disabled Capacity or a hard limit. |

Check current budget and debt, estimated cost, deadline, class reservations, concurrency and per-Operation limits. Reserve resources for recovery and cancellation. Do not bill estimates as actual usage. Underestimates can create debt or trigger a hard cap.

## API examples

```http
POST /tenants/{tenantId}/capacities
PUT /workspaces/{workspaceId}/capacity-assignment
POST /capacity-admissions
POST /capacity-reservations/{operationId}:release
POST /usage-events
GET /capacities/{capacityId}/usage
GET /capacities/{capacityId}/top-consumers
```

Admission request example:

```json
{
  "tenantId": "contoso",
  "capacityId": "cap-7",
  "operationId": "op-100",
  "workloadId": "pipeline",
  "class": "Background",
  "estimatedCuSeconds": 120,
  "deadline": "2026-08-14T01:00:00Z"
}
```

## Published and consumed events

**Publishes:**

- `CapacityStateChanged`, `CapacityAssignmentChanged`
- `CapacityAdmissionDecided`
- `CapacityDebtChanged`, `CapacityThresholdReached`
- `UsageRecorded`

**Consumes:**

- `OperationReady`, `OperationFinished`
- `RuntimeUsageReported`
- `WorkspaceDeleted`
- Plan changes from the billing system.

Release the reservation on `OperationFinished`. For `RuntimeUsageReported`, deduplicate within the tenant by `operation_id + attempt_id + sequence_number`: a retransmission keeps its sequence number, but a new usage sample gets a new one.

Expire abandoned reservations. Revalidate them before dispatch or renewal, and reconcile late usage even after a reservation has been released.

## How domains collaborate

| Domain | Responsibility |
|---|---|
| Asset | Project `CapacityAssignmentChanged` into the Workspace view. Check current assignment when pinning a new run. |
| Access | Limit changes to authorized administrators. |
| Scheduling | Request admission for ready work. Report completion without maintaining a second balance. |
| Workload | Estimate resource needs and report measured usage by Attempt. |
| Data plane | Supply scan and I/O measurements, not billing policy. |

## When to split this service

- Separate admission from configuration when admission requires lower latency or higher availability.
- Extract a streaming metering pipeline when usage events dominate writes.
- Deploy the ledger and billing export separately when settlement requires independent auditing and recalculation.
- Add a placement service for dedicated pools without changing the logical Capacity API.
