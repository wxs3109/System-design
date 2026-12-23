# News Feed: production recovery and observability

> Keep the sharded hybrid feed. Add versioned caches, observability, reconciliation, replay and regional failover so the team can detect missing posts, contain incidents and recover safely.

## Reading order

1. [Production guarantees and invariants](01-version-positioning-and-invariants.md)
2. [Feed capacity estimates and service objectives](02-capacity-estimation-and-slo.md)
3. [News Feed architecture: components and data ownership](03-list-of-roles-components-and-data.md)
4. [FeedItem and the home feed read path](04-home-page-reading-and-feeditem.md)
5. [Choosing and switching distribution modes](05-celebrity-account-judgment-and-mode-switching.md)
6. [Hybrid distribution and cursor pagination](06-mix-distribution-and-paging.md)
7. [Post deletion and consistency](07-post-deletion-and-consistency.md)
8. [The follow relationship lifecycle](08-pay-attention-to-the-life-cycle.md)
9. [Reliable post distribution](09-write-reliability.md)
10. [Sharding and hotspots](10-sharding-and-hotspots.md)
11. [Caching and invalidation](11-caching-and-invalidation.md)
12. [Observability and recovery](12-observability-and-recovery.md)
13. [Migration, disaster recovery and acceptance from 07 to 08](./13-migration-disaster-recovery-and-acceptance-from-07-to-08.md)

## What changes after sharding

- Introduced persistent versions and Cache Versions for FeedItem, Timeline, Following and Post.
- Systematically monitor Outbox age, Queue lag, batch progress and derived data differences.
- Known failures are fixed via Retry/DLQ Rate-limited Replay, silent misses are fixed via Reconciliation.
- Clarify the recovery sequence of shards, Redis, Queue, fact database and region failures.
- Define RPO, RTO, backup, recovery drills and upgrade acceptance criteria.

Review [hybrid distribution](../06-hybrid-distribution-news-feed/README.md) and [sharding](../07-sharding-extension-news-feed/README.md) if the two candidate sources or their partition keys are unfamiliar.

[Return to case design directory](../../README.md)

[Return to News Feed evolution path](../README.md)

[Next: News Feed: rich media and public interactions](../09-rich-media-and-interactive-version-news-feed/README.md)
