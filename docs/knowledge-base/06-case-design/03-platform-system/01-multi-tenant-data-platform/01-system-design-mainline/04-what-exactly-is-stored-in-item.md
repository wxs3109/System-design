# What does an Item store?

## An Item is a logical object

Open the Orders Pipeline. The interface shows one asset, but its parts have different owners:

- **Identity:** `tenant_id`, `workspace_id`, `item_id` and `item_type`.
- **Metadata:** name, owner, status, labels and current version.
- **Definition:** steps, parameters, dependencies and scheduling configuration.
- **References:** input and output tables, Connection and downstream job IDs.
- **Permissions:** who may read, edit, run or share the Item.
- **Operations:** the outcome, errors and resource usage of each run.

## Definitions versus business data

| Item | Saved definition | Business data | Execution |
|---|---|---|---|
| Data Store | Schema, partitions and locations | Files, tables and indexes | Read, write or query data |
| Pipeline | Steps, parameters and triggers | Stored separately | Ingest and orchestrate |
| Code Job | Code, dependencies and configuration | Inputs and outputs in a Data Store | Run isolated code |
| Semantic Model | Relationships, measures and policies | Optional imported or cached data | Refresh or query |
| Report | Layout, charts and model references | Usually no raw data | Issue interactive queries |

The Pipeline defines how to move orders. The Data Store identifies where they belong. An Operation records one run.

## Connections and secrets

A Connection records `tenant_id`, `connection_id`, `source_type`, `endpoint`, `auth_method` and `secret_reference`. The Pipeline stores a Connection ID, never a password. Long-lived secret material belongs in a separate secret store.

```mermaid
sequenceDiagram
    participant W as Worker
    participant C as Credential broker
    participant S as Secret store
    participant D as Data source
    W->>C: Operation context and Connection ID
    C->>C: Check tenant, scope and permissions
    C->>S: Resolve secret reference if needed
    S-->>C: Protected material for exchange
    C-->>W: Short-lived scoped credential
    W->>D: Read permitted data directly
```

Stop issuing credentials when a run ends or access is revoked. Bound existing grants with short lifetimes or online checks. A revocation event alone does not invalidate a credential that a source verifies offline.

## Storage boundaries

| Content | Recommended Storage | Access Features |
|---|---|---|
| Item identity and metadata | Metadata DB | Small transactions, list by Workspace and query by ID |
| Item definition | Versioned Definition Store | Read by version and roll back |
| Files and tables | Shared Data Storage | High-throughput reads and writes |
| Secret | Secret Store | Extremely sensitive, strict audit, short-term authorization |
| Operation status | Operation Store | Status changes frequently, query by time |
| Logs and Metrics | Telemetry Store | Append frequently and aggregate by time and tags |
| Usage | Usage Ledger | Traceable for quota and bill reconciliation |

## Immutable definition versions

Suppose `pipeline-42` points to version 9. The scheduler stores `definition_version=9` when it creates an Operation. Saving version 10 changes the pointer for future runs, not the input to this run or its retries. Retain version 9 while any run references it.

## References and lineage

Use stable IDs instead of names. Each edge describes how an Item uses another resource.

```mermaid
flowchart TB
  P[Pipeline] -->|writes| R[Raw Orders Table]
  N[Notebook] -->|reads| R
  N -->|writes| D[Daily Sales Table]
  S[Semantic Model] -->|reads| D
  RP[Report] -->|uses| S
```

Lineage can warn about downstream dependencies before a move or deletion. Because it is built asynchronously, use authoritative references for any mandatory constraint. A slow lineage index must not block saving an Item.
