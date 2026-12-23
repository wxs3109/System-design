# Workloads and Items

## Saved assets versus engines

An **Item** is an asset saved by a user. A **Workload** provides the engine or tools to create, edit or run certain Item types.

| Workload | Item created or used |
|---|---|
| Data Pipeline Workload | Pipeline |
| Data Engineering Workload | Notebook, Code Job, Data Store |
| SQL Workload | SQL Script, Table, Warehouse |
| BI Workload | Semantic Model, Report |

Multiple Workloads can use the same asset. For example, a Pipeline writes a table that SQL and BI engines read.

## Shared platform and type-specific responsibilities

| Platform | Workload |
|---|---|
| Tenant, Workspace, Item identity | Type-specific Definition Schema |
| Generic CRUD, version and ETag | Editor or type-specific API |
| Identity, Authorization, and Auditing | Verify that definitions are executable |
| Operation, Queue and Cancellation Contract | Runtime and worker implementation |
| Capacity admission and metering | Reporting resource requirements and actual usage |
| Search, lineage events and lifecycle | Extract type-specific references and lineage |

A new engine should not need to implement a separate tenant model, search service or deletion process.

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

The manifest declares supported Item types, definition schemas, operations, required permissions, routing and usage reporting. The platform checks compatibility before dispatch.

## Execution envelope

The platform sends the run context rather than interpreting SQL or rendering charts. This example omits the credential value.

```json
{
  "operationId": "op-100",
  "attemptId": "attempt-2",
  "fencingToken": 2,
  "tenantId": "contoso",
  "itemId": "report-42",
  "definitionVersion": 9,
  "capacityId": "cap-7",
  "deadline": "2026-08-13T10:00:05Z",
  "executionToken": "<redacted>"
}
```

The runtime reports the Attempt outcome, error category and usage. The scheduler owns the Operation's final state.

## Creating an Item

```mermaid
sequenceDiagram
    participant U as User
    participant A as Asset catalog
    participant M as Metadata DB
    participant W as Workload
    U->>A: Create Pipeline
    A->>M: Persist CREATING and outbox entry
    A-->>U: Item ID and lifecycle task ID
    A->>W: Initialize Item for this task
    W->>W: Allocate resources if needed
    W-->>A: Report initialization result
    A->>M: If task is current, set ACTIVE or FAILED
```

The asset domain is the only writer of Item state. A slow Workload need not hold a database transaction open. Retry initialization idempotently and ignore a late result if the Item is being deleted or a newer task owns initialization.

## Saving a definition

Persist immutable version 9 before moving the current pointer from version 8. The client supplies an ETag and an idempotency key:

```http
PUT /items/{itemId}/definition
If-Match: "etag-8"
Idempotency-Key: 7f...
```

- Return the saved outcome for a retry with the same key and request. Reject conflicting reuse.
- Compare the ETag when updating the pointer so two edits cannot silently overwrite one another.
- Keep the previous version readable if the update fails.

## Workload fault isolation

A BI runtime outage prevents live report queries, not catalog reads or Pipeline and SQL jobs. Display the last known status with a timestamp. Bound retries and isolate worker pools to protect shared resources.
