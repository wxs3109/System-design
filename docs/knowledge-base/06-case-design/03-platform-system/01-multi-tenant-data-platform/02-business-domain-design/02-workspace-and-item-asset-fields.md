# Workspace and Item asset domain

**Which assets exist, who owns them and which definition is current?**

The asset catalog owns Workspace and Item identity, ownership, lifecycle and version pointers. It coordinates creation, moves, soft deletion, restoration and final cleanup. It does not run jobs, allocate compute, store source secrets or serve large datasets.

## Authoritative records

```text
Workspace(tenant_id, workspace_id, capacity_id, name, region, state)
Item(
  tenant_id, workspace_id, item_id, item_type, owner_id, state,
  definition_version, etag
)
ItemLocation(tenant_id, item_id, workspace_id)
DefinitionVersion(
  tenant_id, item_id, version, content_uri, content_hash, schema_version
)
ItemReference(tenant_id, source_item_id, target_item_id, reference_type)
LifecycleTask(tenant_id, task_id, resource_id, action, state, cursor)
```

The metadata database owns Workspace and Item identity. The definition store holds immutable content. Search and lineage are derived views.

## Internal capabilities

| Component | Responsibility |
|---|---|
| Workspace Service | Workspace lifecycle and projected Capacity assignment |
| Item Catalog | Common Item CRUD, List and Status |
| Definition Service | Immutable versions, ETags and rollbacks |
| Lifecycle Orchestrator | Asynchronous deletion, recovery, and cross-storage cleanup |
| Outbox Relay | Reliably publish asset events |

Start with one catalog service and keep immutable definition content in separate storage.

## API examples

```http
POST /tenants/{tenantId}/workspaces
GET /workspaces/{workspaceId}/items
POST /workspaces/{workspaceId}/items
GET /items/{itemId}
PUT /items/{itemId}/definition
GET /items/{itemId}/definitions/{version}
DELETE /items/{itemId}
POST /items/{itemId}:restore
```

Routes under `/items/{itemId}` do not name the Workspace, but Item records are sharded by tenant and Workspace. Find the Workspace in `ItemLocation` with the tenant from the caller's token and the Item ID. Write this lookup row before the new Item becomes visible, and update it when the Item moves. It only locates the Item; the Item record still decides whether the Item exists.

To save a definition use:

```http
PUT /items/pipeline-42/definition
If-Match: "etag-8"
Idempotency-Key: save-9-request
```

Persist the definition, then conditionally update the current pointer and outbox in one metadata transaction. A stale ETag must not overwrite a newer version.

## Published and consumed events

**Publishes:**

- `WorkspaceCreated`, `WorkspaceDeleted`
- `ItemCreated` (includes `item_type`), `ItemDefinitionChanged`
- `ItemDeleting`, `ItemDeleted`, `ItemRestored`

**Consumes:**

- `ItemTypeRegistered` from the Workload registry
- `TenantStateChanged` when the tenant is suspended
- `CapacityStateChanged` when the capacity is deleted
- `CapacityAssignmentChanged` to update the Workspace's `capacity_id` from the Capacity domain

Search, lineage, scheduling and permission cleanup consume these events. Only the catalog decides whether an Item exists. `ItemDeleting` blocks new work. `ItemDeleted` signals final deletion, not the start of retention.

## How domains collaborate

| Domain | Responsibility |
|---|---|
| Access | Authorize creation, editing, deletion and restoration. |
| Workload | Validate type-specific definitions and report initialization results. Only the catalog changes Item state. |
| Scheduling | Pin the selected definition version in the Operation snapshot. |
| Connection | Resolve the `connection_id` stored in the definition without exposing secrets. |
| Capacity | Own assignments. The catalog's `capacity_id` is a projection, not a second writer. |
| Data plane | Manage the namespace referenced by a Data Store Item. |

If an engine is unavailable, the catalog can still list Items and show their saved metadata.

## When to split this service

- Extract the definition service when save traffic scales differently from catalog reads.
- Deploy lifecycle orchestration separately when bulk deletion takes hours and competes with interactive edits.
- Separate routing when metadata shards need independent placement and failover.
