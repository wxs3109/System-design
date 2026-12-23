# End-to-end data pipeline

## Set up the sales report

Contoso wants a daily report of sales by date, store and product. Its Sales Analytics Workspace uses a shared Capacity of 64 CU.

- An engineer configures the Orders Database Connection and creates the Orders Pipeline, Sales Data Store and Transform Notebook.
- An analyst defines the Sales Semantic Model and Daily Sales Report.
- A business user can view the Report, not edit it or read arbitrary source tables.

## Background processing

```mermaid
flowchart TB
    S[(Orders)] --> P[Pipeline run] --> R[(Raw orders)]
    R --> N[Notebook run] --> D[(Daily sales)]
```

### Ingest orders

1. Submit the scheduled run with `item_id + trigger_id + scheduled_time`. A late retry keeps the original time and returns the [same Operation](08-from-item-to-operation-define-how-to-become-a-run.md#triggers-and-submission-keys).
2. After admission, the scheduler queues the job and leases an Attempt to a worker.
3. The Connection service verifies access and issues short-lived credentials. The worker reads the order database directly.
4. The worker commits the raw orders partition once for this Operation. The meter records actual usage in CU-seconds.

### Aggregate and refresh

After the raw snapshot commits, submit a Notebook Operation. The worker reads that snapshot, groups orders by date, store and product, then stages a new daily sales table.

The data plane commits the daily sales snapshot and its outbox entry together. The relay publishes `TableSnapshotCommitted`. If a model refresh depends on this event, use `item_id + trigger_id + event_id` to deduplicate redelivery.

The Semantic Model defines relationships, measures such as Total Sales and data permissions. The Report references the model rather than copying the source tables.

## Opening the Report

The gateway authenticates the viewer. The catalog checks tenant and Item access and returns the authorized Report and model versions. Opening a Report does not by itself authorize a query.

```mermaid
sequenceDiagram
    participant U as Viewer
    participant O as Operation service
    participant C as Capacity
    participant B as BI runtime
    participant D as Data plane
    U->>O: Request interactive query
    O->>O: Check query rights and pin versions
    O->>C: Request admission
    C-->>O: ADMIT with reservation
    O->>B: Dispatch admitted Attempt
    B->>D: Read authorized sales columns
    D-->>B: Committed data
    B-->>U: Stream query result
    B-->>O: Report Attempt outcome
```

This is the admitted path. Bound concurrent queries per page, merge equivalent requests only within the same authorization scope and propagate cancellation to the data plane.

## Failure handling

| Failure | Visible result and recovery |
|---|---|
| Duplicate trigger | Return the existing Operation for the same submission key. |
| Worker crash or lost reply | Check the commit record. If no result exists, fence the expired Attempt and recheck before retrying. |
| Partial Notebook output | Readers keep seeing the previous snapshot until a complete one commits. |
| Overload | Enforce class budgets and [admission decisions](09-capacity-and-computing-units.md#admission-and-dispatch). |
| BI failure | Live queries fail, but ingestion can continue. |
| Access revoked | Invalidate policy and result caches and recheck permissions before serving data. |
| Search lag | Retrieve an authorized Item by ID from the catalog. |

## Where the records live

| Content | Store |
|---|---|
| Workspace, Item name and status | Metadata database |
| Pipeline, Notebook, model and Report definitions | Definition store |
| Source endpoint and secret reference | Connection metadata |
| Password or key | Secret store |
| Raw orders and daily sales | Shared data storage |
| Run status and Attempt history | Operation store |
| CU-seconds consumed | Usage ledger |
| Search index and lineage | Derived views |
| User actions | Audit store |

## Interview summary

The Tenant isolates the customer. The Workspace groups assets. Each Operation pins an Item version, a Workload and a Capacity. A durable queue allows retries, while a fenced commit prevents a late Attempt from overwriting published data. To diagnose a stale report, compare the source watermark, committed snapshot, model refresh and query cache version.
