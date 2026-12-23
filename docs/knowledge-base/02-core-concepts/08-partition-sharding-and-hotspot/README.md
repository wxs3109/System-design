# Partitioning, Sharding and Hotspots

Sharding can address a measured capacity, storage or isolation limit. It also adds routing, migration, cross-shard queries, transaction boundaries and recovery work.

## Sharding lessons

1. [When Is Sharding Needed?](01-when-is-sharding-needed.md)
2. [Shard Keys and Routing Strategies](02-shard-key-and-routing-strategy.md)
3. [Rebalancing Shards and Recovering Interrupted Migrations](03-rebalancing-migration-and-failure.md)
4. [Hotspots and Cross-Shard Operations](04-hotspot-and-cross-shard-operation.md)
5. [Sharding Case Studies and Design Checklist](05-case-study-and-design-checklist.md)

## Three distinctions

- **Partition versus shard:** here a partition is a logical unit of data or work; a physical shard can host several partitions. Define the terms when discussing a specific system.
- **Replication versus sharding:** replication copies the same data for redundancy or read capacity. Sharding distributes different data to increase total capacity.
- **Size versus load:** equal bytes per shard do not imply equal work. One small popular object can dominate request volume.

Choose keys that keep frequent requests and strong invariants on as few shards as possible. Then test skew, ownership changes and recovery.
