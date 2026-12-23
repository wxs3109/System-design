# When Is Sharding Needed?

## Which constraint justifies sharding?

Make sure there is at least one hard constraint before considering sharding:

- The data set or index is close to the safe capacity of a single node;
- One node cannot meet peak write demand within the SLO because CPU, IOPS or connections saturate;
- Restoring or rebuilding one node takes longer than the RTO;
- Tenant, geographic or compliance boundaries require separate placement;
- A cluster failure affects too many tenants, so separate failure domains are needed.

Just because "users may grow" is not enough. Sharding introduces routing metadata, migration, cross-shard aggregation, distributed uniqueness, and operational tools immediately, while the benefits may not appear until years later.

## Alternatives before sharding

| Bottleneck | Try first | When sharding is still needed |
|---|---|---|
| Read QPS | Cache, read-only replica, index, request merging | Working set and read throughput still exceed the capabilities of a single cluster |
| Write latency | Shorten transactions, batch processing, asynchronous derived writes, optimize indexes | Authoritative write throughput still reaches the upper limit |
| Storage | Archiving cold data, compressing, detaching blobs | Online data still exceeds safe capacity |
| Hot query | Cache, precomputation or read replica | Several independent keys still saturate the cluster. Splitting a single hot key requires a separate design. |
| Failure impact | Place replicas in independent zones | One cluster still affects too many tenants or takes too long to recover |
| Multi-tenant interference | Quotas, connection pools, and queue isolation | Large tenants require independent capacity or compliance isolation |

Scaling up and adding replicas are usually simpler. Sharding can increase aggregate capacity but does not automatically split a hot key.

## Define the sharding boundary first

When selecting boundaries, give priority to co-locating the following objects:

- Data that are often read together;
- Rows updated together to enforce one invariant;
- Events with strict sequence requirements;
- Records with the same retention and residency requirements.

Partition ticket inventory by `show_id` to keep competing seat claims together. Partitioning by customer would scatter those claims. For a popular event, use a dedicated shard and limit admission so a multi-seat hold remains one local transaction. Splitting inventory by seating area can spread writes, but adjacent-seat searches may span areas. If areas live on different shards, restrict each hold to one area or give up single-shard transactions for cross-area holds.

## Separate logical partitions from physical shards

Avoid `hash(key) % node_count`. Moving from 16 nodes to 17 remaps most keys. Keep logical partitions stable and change only their physical placement:

```mermaid
flowchart TD
  n0["Business key"]
  n1[Logical partition]
  n2[Physical shard]
  n0 --> n1 --> n2
```

Use more logical partitions than nodes so that scaling only moves a subset. The control plane versions the placement map. Clients need a way to refresh stale routes, and owners need a safe migration protocol.

## Cells as failure domains

Group compute, queues, caches and storage into cells and assign each tenant to a cell. Losing one cell then affects only its tenants, provided critical dependencies are isolated too. Cross-cell queries, global uniqueness and tenant moves become harder. A cell can still contain many shards.
