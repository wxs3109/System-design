# Infrastructure for a multi-tenant data platform

## Control plane: managing assets and runs

```mermaid
flowchart TB
  G[API gateway] --> A[Identity and authorization]
  G --> M[Asset catalog]
  M --> D[(Metadata and outbox)]
  M --> V[(Definition store)]
  G --> O[Operation service]
  O --> C[Capacity manager]
  O -->|admitted work| Q[Durable queues]
```

The gateway authenticates, routes and rate-limits calls. Each service authorizes the requested action. The catalog owns Workspace and Item metadata. The Operation service deduplicates submissions and records run status. The Capacity manager decides how much compute the run can use.

## Compute and data planes: executing a run

```mermaid
flowchart TB
  Q[Durable queues] --> R[Workload router]
  R --> W[Isolated worker pools]
  W -->|request access| B[Credential broker]
  B --> S[(Secret store)]
  W -->|read| X[(Source)]
  W -->|read or commit| D[(Shared storage)]
  W -->|usage| U[Metering]
```

The compute plane selects a runtime and allocates resources. Pipeline, Notebook, SQL and BI workers can run in separate pools. The data plane serves large files and tables and publishes committed snapshots.

## Why bulk data bypasses the API gateway

| Path | What crosses the boundary | Route |
|---|---|---|
| Control | Item IDs, definitions, commands | The gateway routes a client request to the catalog or Operation service. |
| Data | Files, partitions and query results | An authorized worker reads a source and transfers data directly to storage. |

Proxying every multi-gigabyte transfer through the control plane would consume the bandwidth and connections needed for small management calls. Issue short-lived, scoped credentials instead.

## Scaling metadata, queues and storage

- **Metadata:** Start with `hash(tenant_id, workspace_id)`. Keep most Workspace transactions local while distributing a large tenant's Workspaces across shards. A route such as `GET /items/{itemId}` does not name the Workspace, so keep a small lookup table `ItemLocation(tenant_id, item_id) → workspace_id`, sharded by `hash(tenant_id, item_id)`. The catalog takes the tenant from the caller's token, reads the lookup and then goes to the Workspace shard.
- **Queues:** Partition by tenant, Capacity, Workload and priority. Enforce fair scheduling as well as partitioning so a busy queue cannot take every worker.
- **Data:** Shard and replicate storage independently of API request volume. Return authorized locations or handles, not the entire dataset.

## Search and lineage are derived views

```mermaid
flowchart LR
  M[Metadata transaction] --> O[Outbox relay] --> E[Event bus] --> X[Search and lineage]
```

Save the Item change and its outbox record in the same transaction. Indexing can lag without blocking a save. A lookup by ID checks authorization and reads authoritative metadata.

## Reliability boundaries

- Replicate metadata synchronously across availability zones and keep tested backups.
- Persist a definition before updating its current version pointer.
- Lease jobs from durable queues. Make writes idempotent and reject commits from stale Attempts.
- Rebuild derived views from authoritative records and retained events.
- Enforce per-tenant rate limits and per-Capacity and per-Workload concurrency limits.
