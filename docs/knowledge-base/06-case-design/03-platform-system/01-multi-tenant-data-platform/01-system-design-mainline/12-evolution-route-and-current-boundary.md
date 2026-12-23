# Scaling and fault isolation

## Start with one cluster

In one region, use a metadata database, durable queues, Workload worker pools and shared storage. Enforce tenant boundaries and compute budgets from day one. Trace one authorized run from submission through commit before adding more infrastructure.

## Isolate hot tenants and Capacities

| Pressure | Mechanism |
|---|---|
| Metadata reads saturate the primary | Shard by tenant and Workspace, keeping common transactions local. |
| Long jobs block queries | Partition by Capacity, Workload and priority. Reserve interactive and system shares. |
| One tenant monopolizes workers | Limit tenant request rates, CU usage and concurrent jobs. Move hot tenants to separate shards or pools if necessary. |

These changes address contention. A shared deployment or regional failure can still affect everyone.

## Limit the blast radius with cells

Give each cell its own APIs, metadata shards, queues, Capacity manager and worker pools. A directory maps `tenant_id` to `cell_id`. Cache versioned routes and reject obsolete ownership epochs so a directory outage or tenant move cannot silently create a second writer.

Scale cells independently and roll out new versions gradually, one cell at a time. This limits the impact of a failed release but does not protect every cell from a regional outage.

## Recover across regions

- Assign a home region and replicate metadata and definitions to a recovery region. Replicate business data according to its recovery tier.
- Fence the old writer before failover. Check that every restored pointer resolves to a durable definition or snapshot.
- Rebuild pending work from durable Operation and commit records rather than running two independent active queues.
- Test the [recovery objectives](01-scenarios-and-requirements.md#service-objectives-and-failure-boundaries) for each store and for a complete user journey.

Concurrent writes in multiple regions would complicate Item editing, deduplication and metering. Add them only if a requirement justifies conflict resolution.

## Stable user-facing contracts

```mermaid
flowchart TB
  T[Tenant] --> W[Workspace] --> I[Item] --> O[Operation]
  T --> C[Capacity] --> O
  WL[Workload] --> O
```

The deployment changes from one database to many cells. Clients still identify a Tenant, save Items in Workspaces and submit Operations against a Capacity.
