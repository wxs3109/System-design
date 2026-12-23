# News Feed: read scaling

> Targets approximately 1 million DAU. Inherits the synchronous standby, Backup and Failover of 02, and adds independent Read Replica, Cache and Query Governance.

## Reading order

1. [Why scale reads after protecting writes?](01-why-expand-reading-after-the-data-is-reliable.md)
2. [Read scaling: architecture and request paths](02-architecture-and-request-link.md)
3. [Caching, replicas and consistency](03-caching-replicas-and-consistency.md)
4. [Bottlenecks and upgrade signals](04-bottlenecks-and-upgrade-signals.md)
5. [Migration, failure and rollback from 02 to 03](05-migration-failure-and-rollback-from-02-to-03.md)

## What this version adds

- Route feed query traffic to database read replicas.
- The API remains stateless and accesses the database through a connection pool.
- Cache following lists and post bodies in Redis. Give the first feed page a short TTL.
- The home page continues to use keyset pagination and does not use large OFFSET.
- Measure replication lag, cache hit rate and feed query latency.

## What this version deliberately excludes

- FeedItem is not created.
- Do not use message queue and background distribution Worker.
- Don't fan-out on write.
- Do not split Post and Follow databases.
- No discussion of Celebrity Account's Hybrid Fan-out.
- No changes to the [fixed feed contract](../00-0108-evolution-contract.md#fixed-function).

## Design summary

The primary still handles all writes. A first-page cache hit avoids the join; a miss moves the same join to a read replica. This reduces contention without reducing the per-query work on a miss.

[Return to News Feed evolution path](../README.md)
