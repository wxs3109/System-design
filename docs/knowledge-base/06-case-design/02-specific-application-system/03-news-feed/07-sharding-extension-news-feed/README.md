# News Feed: sharding

> Functionality and feed algorithm are the same as 06. This version only shards fact data, derived indexes and tasks according to stable keys to solve capacity, throughput and hot spots.

## Reading order

1. [Why sharding now?](01-why-sharding-now.md)
2. [Choosing shard keys by access pattern](./02-how-to-fragment-various-types-of-data.md)
3. [Hotspots, replication and routing](03-hotspots-replication-and-routing.md)
4. [Online migration and consistency verification](./04-online-migration-and-consistency-verification.md)
5. [Sharding failure and upgrade signals](05-sharding-failure-and-upgrade-signals.md)

## What carries over from version 06

- Regular authors use WRITE, Celebrity Account uses READ.
- Two-way merge of FeedItem and Author Timeline.
- Post and Follow are authoritative. All derived indexes can be rebuilt.
- External APIs and product functionality remain unchanged.

## What this version adds

- Shard Router, virtual bucket and shard map;
- The partition key of each Store;
- Shard replication, hotspot detection, bucket migration and rate limiting;
- Fan-out batch is split by target FeedItem shards.

## What this version deliberately excludes

- No new product features will be added;
- Do not mix cached versions, full-link Reconciliation, DLQ operation and maintenance, and disaster recovery into the sharding design;
- [Production recovery](../08-resumable-production-version-news-feed/README.md) covers these concerns separately.

[Return to evolution route](../README.md)
