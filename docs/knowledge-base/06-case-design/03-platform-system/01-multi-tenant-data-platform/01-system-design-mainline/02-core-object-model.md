# Core object model

## Ownership, execution and budget

| Object | Purpose | Example |
|---|---|---|
| Tenant | Enterprise security and governance boundary | Contoso |
| Capacity | Compute budget allocated to the tenant | 64 compute units |
| Workspace | Collaboration and default permissions | Sales Analytics |
| Item | A saved asset | Orders Pipeline |
| Workload | An engine or capability that handles Item types | Pipeline engine |
| Operation | One logical run of an Item version | Today's ingestion |
| Attempt | One execution of an Operation | Retry on a second worker |

```mermaid
erDiagram
    TENANT ||--o{ CAPACITY : owns
    TENANT ||--o{ WORKSPACE : contains
    CAPACITY ||--o{ WORKSPACE : serves
    WORKSPACE ||--o{ ITEM : contains
    WORKLOAD ||--o{ ITEM_TYPE : defines
    ITEM_TYPE ||--o{ ITEM : instantiates
    ITEM ||--o{ OPERATION : runs
    CAPACITY ||--o{ OPERATION : funds
    OPERATION ||--o{ ATTEMPT : has
```

A tenant owns Workspaces and receives a budget. A Workspace contains Items, not engines or machines. An Operation records the Item, Workload and Capacity together. The platform can share a worker pool across Capacities or dedicate one to a large customer without changing who owns the data.

## What a customer saves

| Item type | What is saved | What can be done |
|---|---|---|
| Data Store | Files, tables, and data locations | Read, write and query data |
| Pipeline | Data sources, steps and dependencies | Ingestion and orchestration |
| Code Job | Notebook, SQL, or script | Transform and analyze data |
| Semantic Model | Tables, relationships, measures and permissions | Provide unified business semantics |
| Report | Page, chart and model references | Display query results |

## Where an Item's state lives

An Item is a logical object, not one database row. Follow its ID across these stores:

| Content | Store | Reason |
|---|---|---|
| Tenant, Workspace, type, name and lifecycle | Metadata database | Small transactions and indexed lookups |
| Pipeline graph, Notebook code or Report layout | Definition store | Immutable versions and rollback |
| Files and tables | Shared data storage | Independent throughput and storage scaling |
| Runs and retries | Operation store | Frequent status changes and separate retention |
| Logs and metrics | Telemetry store | Append-heavy writes and time-range queries |

## Minimal schema

```text
Tenant(tenant_id, name, state)

Capacity(capacity_id, tenant_id, total_units, state)

Workspace(
  tenant_id, workspace_id, capacity_id, name, region, state
)

Item(
  tenant_id, workspace_id, item_id, item_type, workload_id,
  name, state, definition_version, etag
)

Operation(
  tenant_id, capacity_id, workspace_id, item_id, operation_id,
  workload_id, definition_version, class, state, consumed_cu_seconds
)

Attempt(
  tenant_id, operation_id, attempt_id, worker_id, state,
  lease_until, fencing_token, started_at, ended_at
)

Connection(
  tenant_id, connection_id, source_type, endpoint, secret_reference
)

Principal(principal_id, principal_type)
TenantMembership(tenant_id, principal_id, tenant_role, state)
WorkspaceRole(tenant_id, workspace_id, principal_id, role)
```

These are logical views. Capacity owns assignments and usage totals, even when another service displays them.

`Principal` is a global identity. One principal can belong to several tenants. Tenant-scoped memberships, roles, resources, run records and messages carry `tenant_id`. Resolve immutable IDs within exactly one verified tenant context, never by a mutable display name.

## Item lifecycle

```mermaid
flowchart TB
  CREATING --> ACTIVE --> DELETING --> SOFT_DELETED
  CREATING --> FAILED
  FAILED -->|retry| CREATING
  FAILED -->|clean up| DELETING
  SOFT_DELETED -->|restore during retention| ACTIVE
  SOFT_DELETED -->|retention expires| PURGED
```

The asset domain owns these transitions. It creates the identity before a Workload allocates resources. A failed initialization remains visible so it can be retried or cleaned up. Only an authorized restore of a retained, previously active Item can return it to `ACTIVE`.
