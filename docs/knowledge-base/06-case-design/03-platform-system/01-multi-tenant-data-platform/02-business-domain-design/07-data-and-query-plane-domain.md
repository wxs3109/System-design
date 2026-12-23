# Data and query plane domain

**How can engines read and write large datasets without exposing partial results?**

The data plane owns namespaces, files, tables, partitions, manifests and snapshots. It enforces scoped access and handles staging, integrity checks, replication, backup, retention and cleanup. The control plane stores references rather than forwarding bulk data. The data plane does not edit Item definitions, grant Workspace roles or make admission decisions.

## Authoritative records

```text
DataNamespace(tenant_id, item_id, namespace_id, region, state)
Table(tenant_id, table_id, namespace_id, schema_version, current_snapshot_id)
Partition(tenant_id, table_id, partition_key, data_files)
Snapshot(
  tenant_id, table_id, snapshot_id, parent_snapshot_id,
  operation_id, manifest_uri, committed_at
)
StagingWrite(tenant_id, operation_id, attempt_id, path, fencing_token, state)
RetentionPolicy(tenant_id, resource_id, retention_class, purge_after)
```

The catalog references `namespace_id` for a Data Store Item. It does not copy the file inventory. Start with object storage and a transactional table metadata service rather than building a distributed file system.

## Write and commit

```mermaid
sequenceDiagram
    participant W as Worker
    participant S as Staging
    participant C as Commit service
    participant T as Table metadata
    participant O as Scheduler
    W->>S: Write files for this Attempt
    W->>C: Submit manifest, base version and token
    C->>C: Validate staged files
    C->>T: Conditional snapshot transaction
    T-->>C: Committed snapshot ID
    C-->>W: Return commit receipt
    W->>O: Report Attempt and snapshot ID
    O->>C: Verify commit for Operation
    C-->>O: Confirm committed snapshot
```

Enforce one commit per tenant, table and Operation. Return an existing receipt on retry. For a new commit, check the active lease, fencing epoch and expected base snapshot atomically with publishing the pointer, receipt and outbox record. A separate check before the transaction leaves a race. Advance the commit guard before allowing a replacement Attempt to write.

Readers pin a committed snapshot. Unpublished staging files are invisible. Reclaim them only after checking active Attempts, manifest references and retention.

## Reading and querying

| Path | Data access |
|---|---|
| Batch worker | Resolve a snapshot and read its files and partitions directly. |
| Interactive runtime | Resolve table metadata, scan partitions in parallel and stream the authorized result. |

Check current authorization before cache reuse. Include the tenant, effective access scope, policy version, query fingerprint, parameters and snapshot IDs in the cache key. A policy version alone cannot distinguish two users with different row filters.

## API examples

```http
POST /data-namespaces
POST /tables/{tableId}/staging-writes
POST /tables/{tableId}/snapshots:commit
GET /tables/{tableId}/snapshots/{snapshotId}
POST /data-access-tokens:issue
POST /queries
DELETE /data-namespaces/{namespaceId}
```

Large file uploads from external clients usually use pre-signed URLs or chunked upload sessions, and data bypasses the control plane API.

## Published and consumed events

**Publishes:**

- `DataNamespaceCreated`, `DataNamespacePurged`
- `TableSnapshotCommitted` (table, snapshot and Operation IDs; stable `event_id` on redelivery), `TableSchemaChanged`
- `DataReplicationLagChanged`
- `StagingCleanupFailed`

**Consumes:**

- `ItemCreated` for a Data Store Item (filter by `item_type`), `ItemDeleting`, `ItemRestored`
- `OperationCancelRequested`
- `CredentialRevoked`
- Retention and disaster recovery policy changes.

## How domains collaborate

| Domain | Responsibility |
|---|---|
| Asset | Own the Data Store Item and reference its namespace. Coordinate deletion and restoration. |
| Connection | Issue limited-scope data credentials. |
| Workload | Read committed inputs and stage outputs per Attempt. |
| Scheduling | Supply lease and fencing information and verify the commit receipt. |
| Capacity | Meter reported usage, including scan bytes and I/O. |
| Access | Define permissions for users and Operations. |

## When to split this service

- Scale table metadata independently when request rate and object throughput diverge.
- Separate interactive and batch pools when scans compete for resources.
- Route replication by tenant and data class when regional residency policies differ.
- Partition large manifests when table metadata becomes a hot spot.
