# Scenarios and requirements

Design a multi-tenant analytics service for enterprise customers. Start with a single team that needs a daily sales report. Then ask what happens when many customers share the same storage and compute pools.

## From orders to a report

1. An administrator sets up a Tenant and allocates a compute budget called Capacity.
2. The data team creates the Sales Analytics Workspace, assigns roles and binds it to that Capacity.
3. Engineers connect the orders database and schedule a Pipeline to ingest orders into a Data Store.
4. A Notebook or SQL job cleans the data and builds a daily sales table.
5. An analyst defines a Semantic Model and designs a Report using it.
6. A viewer opens the Report. Interactive queries and background jobs draw on the same Capacity.

## Minimum capabilities

| Path | What the platform must support |
|---|---|
| Management | Manage tenants, workspaces, budgets, membership and permissions. |
| Authoring | Create, edit, share and delete versioned assets called Items. |
| Data | Connect to sources, store files and tables, and read committed results. |
| Execution | Schedule retryable jobs and run low-latency queries with deadlines. |
| Governance | Admit, delay, throttle or reject work and record actual compute usage. |

## Target scale versus the first deployment

These are hypothetical design inputs, not measurements of a particular product.

| Indicators | Design values |
|---|---:|
| Tenants | 100,000 |
| Daily active users | 10,000,000 |
| Workspaces | 10,000,000 |
| Items | 1,000,000,000 |
| Peak metadata reads | 500,000 QPS |
| Concurrent jobs and queries | Millions |
| Total amount of data | Exabytes |

Start in one cell. Carry tenant context on every tenant-scoped request, store Item definitions separately from business data, queue background work durably and enforce compute budgets. A failed engine must not disable unrelated engines or the catalog.

At one billion Items across ten million Workspaces, the mean is only 100 Items per Workspace. It tells you nothing about the busiest Workspace. Measure the distribution of reads and writes before choosing [shard and cell boundaries](12-evolution-route-and-current-boundary.md#isolate-hot-tenants-and-capacities).

## Service objectives and failure boundaries

| Path | Design target |
|---|---|
| Metadata reads | p99 below 100 ms at normal load and 99.99% monthly availability |
| Metadata writes | p99 below 300 ms at normal load. Acknowledged writes survive loss of one availability zone. |
| Interactive admission | Return `ADMIT`, `DELAY`, `THROTTLE` or `REJECT` within 200 ms for 99% of requests. This is not a query completion target. |
| Interactive query | Enforce deadlines and cancellation. Identify partial results and failures explicitly. |
| Background job | Never silently drop an accepted Operation. Allow repeated Attempts but only a valid lease holder may publish output. |
| Fairness | Limit an over-budget tenant without consuming other tenants' reserved shares. |
| Revocation | Block new control and data access within 60 seconds. Check high-risk grants against current policy and fail closed. |
| Cell isolation | Preserve metadata access and admission in healthy cells. |
| Regional recovery | Metadata: RPO below one minute, RTO below 30 minutes. Definitions: RPO below five minutes, RTO below one hour. |
| Derived indexes | Keep authorized reads by ID available during a rebuild. |
| Observability | Measure success rate, p99, queue delay, throttling and usage. Use scoped records for per-tenant investigations. |

The recovery point objective (RPO) limits acceptable data loss. The recovery time objective (RTO) limits time to restore service. A regional loss differs from losing one zone.

## Out of scope

Do not design individual query engines, cross-region multi-writer editing, a plug-in marketplace, billing settlement or vendor-specific pricing. Treat the Semantic Model as a versioned query input.
