# Multi-tenant data layout

Every tenant-owned record needs four answers: **Who owns it? Who can access it? Where does it live? How can it be moved or deleted independently?** A tenant column is only part of the answer.

## Ownership and isolation boundaries

| Concept | Meaning | Isolation role |
|---|---|---|
| Tenant | Organization or independent customer | Top-level boundary in this model |
| Workspace | Collaboration space within a tenant | May impose additional access rules |
| User | Identity with memberships in one or more tenants | Identity alone does not select an authorized tenant |
| Subscription or capacity | Billing or compute allocation | Does not establish data ownership |

A user can have different roles at two companies. Store each role on the relevant membership. Define whether items can move between tenants, what workspace deletion means, which aggregates may cross tenants and whether billing ownership differs from data ownership.

## Storage layouts

### Shared tables

Many tenants share a schema, and each tenant-owned row carries `tenant_id`. This improves resource utilization and simplifies upgrades. Every query must enforce scope, large tenants can compete for resources, and restoring or exporting just one tenant requires explicit filtering.

### Per-tenant schemas

Separate schemas within one database give names and migrations clearer boundaries. Many schemas complicate upgrades and connection management. Verify privileges and routing: naming a schema after a tenant does not secure it.

### Per-tenant databases

Independent databases can simplify tenant-specific recovery, residency and capacity management. Costs include idle capacity for small tenants, connection and upgrade overhead, and additional work to aggregate operational metrics. Verify physical isolation separately.

### Hybrid placement

Small tenants can share storage while large or regulated tenants use dedicated databases. Keep an authoritative placement record with `tenant_id`, location, region, status and routing version. Resolve the location from the stable tenant ID rather than encoding database addresses in business IDs. See [partitioning and hotspots](../../02-core-concepts/08-partition-sharding-and-hotspot/README.md).

## Tenant-scoped keys

In this shared-table model, workspace and item IDs are unique within a tenant.

| Table | Key | Constraint |
|---|---|---|
| Tenant | `tenant_id` | Globally unique tenant |
| Workspace | `(tenant_id, workspace_id)` | One workspace per local ID |
| Item | `(tenant_id, item_id)` | Reference a workspace in the same tenant |
| Membership | `(tenant_id, user_id)` | One current membership per user and tenant |

### Primary keys and business uniqueness

- Include tenant scope in keys for tenant-local IDs. A global surrogate ID does not remove the need to enforce ownership.
- Item names are unique within a workspace: `UNIQUE (tenant_id, workspace_id, normalized_name)`. Dropping `workspace_id` would prevent two workspaces within one tenant from reusing a name.
- If an idempotency key is valid only within a tenant, include that tenant in its uniqueness constraint.

### Foreign keys and references

Reference `Workspace` using `(tenant_id, workspace_id)`. Using only `workspace_id` could attach an item to another tenant's workspace. Prefer a composite foreign key or an equivalent enforced constraint. Where the database cannot enforce it, validate the relationship on the write path, protect it against concurrent changes and audit stored references. Offline checks alone are not prevention.

### Indexes

List the actual queries: item lookup, workspace pagination by update time and item ID, tasks by status, and membership lookup. Each path must constrain the tenant. `tenant_id` need not lead every index, but a scoped equality prefix often helps. See [composite index order](../04-index-and-query-path/README.md#choosing-composite-index-order).

## Tenant context in queries

Authenticate the caller, verify membership and authorize the requested resource and action. Derive trusted tenant context from that decision rather than trusting a client-supplied ID. Fetch an item within its tenant rather than checking ownership after an unscoped lookup.

1. Require tenant context in data access methods, including background jobs, exports and cleanup tasks.
2. Apply tenant predicates to reads, writes, joins and deletes.
3. Where supported, add row-level security and verify how pooled connections reset tenant context.
4. Record tenant scope in audit events.
5. Create two test tenants with the same local IDs. Verify that a caller authorized for only one cannot read or modify the other's records or create cross-tenant references.

## Moving a tenant to a dedicated database

Keep business IDs stable during the move. Enumerate the tenant's authoritative records, capture concurrent writes and compare counts, versions and business invariants at a common checkpoint. Fence the old writer before enabling the new one. Record the routing version and switch time. See [migration and cutover](../../05-general-design-patterns/10-evolution-and-data-migration/README.md).

## Residency, export and deletion

### Data residency

Record permitted locations in tenant placement. Check source records, derived indexes, analytics and backups against that policy. Keep only necessary routing metadata in a global catalog. Confirm what identifying information may leave the designated region.

### Tenant export

Define which authoritative records, relationships, blobs, versions and audit events to export. Identify omitted rebuildable indexes, the snapshot represented, and how to verify counts, checksums and referential integrity.

### Tenant deletion

Mark the tenant as deleting and block new writes. Track cleanup of database rows, objects, search entries, caches, analytical copies and pending jobs. Document legal holds, backup expiration and evidence of completed cleanup. Deleting the tenant row alone does not remove all its data. See [deletion and tombstones](../09-schema-evolution-and-data-life-cycle/README.md#soft-deletion-hard-deletion-and-tombstones).

## Tenant isolation pitfalls

A user ID cannot identify a tenant when one user belongs to several organizations. A globally unique item ID does not establish permission. A safe online lookup does not protect a background export that omits the tenant predicate.

## Tenant layout and isolation test plan

- [ ] Map tenant, workspace, user and billing ownership.
- [ ] Justify shared, dedicated or hybrid placement.
- [ ] Show tenant scope in keys, constraints, references and query paths.
- [ ] Trace trusted tenant context through requests and jobs.
- [ ] Document placement, residency, export and deletion contracts.
- [ ] Test that unauthorized cross-tenant reads, writes and references fail without changing data.
