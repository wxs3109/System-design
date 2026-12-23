# Platform roles and usage

## From an empty tenant to the first report

| Role | Actions | Boundary |
|---|---|---|
| Tenant administrator | Set up a Tenant, allocate Capacity and set policy. | Does not define processing logic. |
| Workspace administrator | Create a Workspace, assign Capacity and grant roles. | Cannot change enterprise policy by default. |
| Creator | Configure a Connection, create Items and run a Pipeline. | Cannot grant arbitrary data access. |
| Consumer | Open a Report and run approved queries. | Cannot edit definitions as a viewer. |

A person can hold multiple roles. Evaluate the requested action, not a job title.

- **Ownership:** The Tenant contains the Workspace, which contains the Item.
- **Budget:** The Tenant allocates Capacity. A new Operation uses the Workspace's assigned Capacity. Reassignment does not move any data.

## Saving a definition versus running it

A creator saves an Orders Pipeline: every day at 01:00, read new orders, write them to `orders_raw` and start aggregation after the write commits.

- **Item:** The editable Pipeline persists across many scheduled runs.
- **Operation:** At 01:00 the scheduler pins one definition version for that run and records its outcome.
- **Attempt:** If a worker fails, another worker can retry the same Operation. The original execution also counts as an Attempt.

## Management, authoring and execution

Administrators manage membership, policies and resources. Creators edit versioned definitions. These actions use the control plane. A job or report query also uses the compute plane and consumes Capacity.

A BI runtime outage can prevent a live query while users can still list Reports and inspect their definitions. Track availability for these paths separately.

## Platform API

```http
POST /tenants/{tenantId}/workspaces
POST /workspaces/{workspaceId}/members
POST /workspaces/{workspaceId}/items
PUT  /items/{itemId}/definition
POST /items/{itemId}/operations
GET  /operations/{operationId}
POST /operations/{operationId}:cancel
GET  /capacities/{capacityId}/usage
```

These calls carry metadata, definitions and commands. Workers transfer large datasets directly to and from storage with scoped credentials.

## Interactive and background execution

| Mode | Example | Scheduling requirement |
|---|---|---|
| Background | Pipeline, Notebook, model refresh | Durable queuing and retries for jobs lasting minutes or hours |
| Interactive | SQL query, open Report | Short deadlines and prompt cancellation while a user waits |

Both paths share identity, asset and budget checks. Separate queues keep slow batch jobs from blocking interactive work.
