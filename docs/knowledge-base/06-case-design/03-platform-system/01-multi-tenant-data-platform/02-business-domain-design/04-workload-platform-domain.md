# Workload platform domain

**Which engine supports this Item type, and where should an Attempt run?**

A Workload is a processing capability, not a saved asset or an individual run. This domain registers engines, validates definitions, extracts references and routes Attempts to compatible runtimes. It owns runtime health, gradual rollout, fault isolation and usage reporting formats. It does not own tenant permissions, compute budgets or final Operation state.

## Authoritative records

```text
Workload(workload_id, version, state, runtime_endpoint)
ItemType(item_type, workload_id, definition_schema_versions)
OperationType(name, workload_id, execution_class, retry_contract)
RuntimeDeployment(workload_id, region, cell_id, version, health)
MeteringSchema(workload_id, schema_version)
```

These platform-wide registry records describe engines, not tenant assets. The asset domain owns each Item and the scheduler owns each Operation.

## Control plane and runtime

- **Shared control plane:** registry, schemas, compatibility checks, version rollout and routing.
- **Isolated runtimes:** Pipeline, Notebook, SQL and BI worker pools. A BI outage must not prevent Pipeline execution.

## Workload registration contract

```json
{
  "workloadId": "bi",
  "version": "2.0",
  "itemTypes": ["SemanticModel", "Report"],
  "operations": ["Query", "Refresh"],
  "definitionSchemas": ["1.0", "2.0"],
  "requiredPermissions": ["Item.Read", "Data.Read"],
  "runtimeEndpoint": "workload://bi-runtime",
  "meteringSchema": "cu.bi.v1"
}
```

The manifest lets the platform validate a request and locate an engine without understanding chart rendering, SQL optimization or Notebook kernels.

## API examples

```http
POST /workloads:register
POST /workloads/{workloadId}/definitions:validate
POST /workloads/{workloadId}/references:extract
GET /workloads/{workloadId}/runtime-route
POST /runtime/operations:execute
POST /runtime/operations/{operationId}:cancel
```

The [execution envelope](../01-system-design-mainline/07-workload-and-item.md#execution-envelope) carries the tenant, Operation, Attempt, fencing token, Item version, Capacity, deadline and short-lived execution credential.

## Published and consumed events

**Publishes:**

- `WorkloadRegistered`, `WorkloadVersionChanged`
- `WorkloadHealthChanged`
- `ItemTypeRegistered`
- `RuntimeUsageReported` for metering
- `WorkloadExecutionReported` for the outcome of an Attempt, not the final Operation state

**Consumes:**

- `OperationCancelRequested`
- `CredentialRevoked`

Definition validation and execution are commands, not additional events. The catalog calls `definitions:validate`; the scheduler dispatches an Attempt only after the Capacity domain admits the run.

## How domains collaborate

| Domain | Responsibility |
|---|---|
| Asset | Own the Item lifecycle. Request type-specific validation and initialization from the Workload. |
| Scheduling | Dispatch leased Attempts and verify outcomes before finalizing Operations. |
| Capacity | Decide admission and meter actual runtime usage. |
| Connection | Issue short-lived credentials scoped to the run. |
| Data plane | Serve inputs and conditionally commit outputs. |

## When to split this service

- Deploy registry management and runtime routing separately when their availability targets diverge.
- Separate worker pools when engines have different resource profiles, release cycles or failure boundaries.
- Isolate third-party runtimes behind a sandbox, contract validation and explicit network policies.

Keep old definition versions executable during gradual rollout and rollback.
