# Multi-tenant data platform

Follow a sales report from its saved definition to a live query. Then look at the same run from the perspective of each domain. A domain owns a decision or a record; it does not have to be a separate service on day one.

## How the objects fit together

```mermaid
flowchart TB
    T[Tenant] --> W[Workspace] --> I[Item]
    T --> C[Capacity]
    I -->|version| O[Operation]
    C -->|budget| O
    O --> A[Attempt]
    R[Workload runtime] -->|executes| A
    A --> D[Data plane]
```

A Workspace owns an Item. Its Capacity assignment determines which budget a new Operation uses. Changing that assignment does not move the Item's data. Retrying an Operation creates a new Attempt against the same definition.

## Worked design

| Topic | Question |
|---|---|
| [Scenarios and requirements](01-system-design-mainline/01-scenarios-and-requirements.md) | What scale and guarantees drive the design? |
| [Core object model](01-system-design-mainline/02-core-object-model.md) | How do ownership and budget differ? |
| [Platform usage](01-system-design-mainline/03-platform-usage-model-who-is-doing-what.md) | Who creates, runs and reads a report? |
| [Item storage](01-system-design-mainline/04-what-exactly-is-stored-in-item.md) | Where do definitions, data and secrets live? |
| [Infrastructure](01-system-design-mainline/05-infrastructure.md) | How do the control, compute and data planes interact? |
| [Tenant isolation](01-system-design-mainline/06-multi-tenancy-and-permission-isolation.md) | Which checks apply to the caller and the data? |
| [Workloads and Items](01-system-design-mainline/07-workload-and-item.md) | What must a new engine implement? |
| [From Item to Operation](01-system-design-mainline/08-from-item-to-operation-define-how-to-become-a-run.md) | What stays fixed on a retry? |
| [Capacity and compute units](01-system-design-mainline/09-capacity-and-computing-units.md) | Who may run now, and how is usage measured? |
| [End-to-end data pipeline](01-system-design-mainline/10-end-to-end-data-pipeline.md) | How does an order become a report? |
| [Reliability and recovery](01-system-design-mainline/11-reliability-deletion-and-recovery.md) | How do failures, deletion and restoration affect readers? |
| [Scaling and fault isolation](01-system-design-mainline/12-evolution-route-and-current-boundary.md) | When do shards, cells and a recovery region become necessary? |

Before designing isolation, distinguish [authentication](../../../07-security-and-observability/01-authentication-and-authorization/README.md) from [authorization](../../../07-security-and-observability/01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md). After the pipeline, try the [report walkthrough](../../../07-security-and-observability/README.md#a-mid-level-walkthrough-follow-one-report-request): how would you detect a stale report when every request succeeds?

## Seven domains in one run

| Domain | Decision during a run | Authoritative records |
|---|---|---|
| [Tenant and User Access Domain](02-business-domain-design/01-tenant-and-user-access-domain.md) | May the caller run this Item? | Tenant, membership, roles, permissions |
| [Workspace and Item Asset Domain](02-business-domain-design/02-workspace-and-item-asset-fields.md) | Which Item version is active? | Workspace, Item, definition versions |
| [Operation and Job Scheduling Domain](02-business-domain-design/05-operation-and-job-scheduling-domain.md) | Is the run ready? Which Attempt holds the lease? | Trigger, Operation, Attempt, lease |
| [Capacity and Resource Governance Domain](02-business-domain-design/06-capacity-and-resource-governance-domain.md) | Can this run use the assigned budget? | Capacity, assignment, reservation, usage ledger |
| [Workload Platform Domain](02-business-domain-design/04-workload-platform-domain.md) | Which engine can execute this definition? | Workload, Item type, runtime contract |
| [Connection and Data Access Domain](02-business-domain-design/03-connection-and-data-access-domain.md) | Which data may the worker access? | Connection, secret reference, credential grant |
| [Data and Query Plane Domain](02-business-domain-design/07-data-and-query-plane-domain.md) | Which complete snapshot may readers see? | Namespace, table, snapshot, manifest |

For a table write, the data plane commits the snapshot. The scheduler verifies that commit before reporting success. A worker finishing its code is not sufficient.

## Term mapping with Microsoft Fabric

Use these examples to connect the case to a product. The seven domains describe this design, not Fabric's internal architecture.

| Case concept | Microsoft Fabric example |
|---|---|
| Tenant | The organization's Fabric tenant, aligned with its Microsoft Entra tenant |
| Capacity | Fabric capacity, measured in Capacity Units (CUs) |
| Workspace | A shared space where a team creates and manages Items |
| Item | Lakehouse, Notebook, Pipeline, Semantic Model or Report |
| Workload | Data Engineering, Data Factory or Power BI |
| Shared storage | OneLake |

## Practice: change one assumption

- A Workspace moves to another Capacity while a job is queued. Which budget applies to that run?
- A worker loses its lease after staging files. What blocks a late commit?
- A report opens but shows yesterday's totals. Which records distinguish a stale cache from a failed refresh?
