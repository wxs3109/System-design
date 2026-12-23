# News Feed: hybrid distribution

> Keep the same feed semantics while limiting write amplification for popular authors. Sharding and disaster recovery come later.

## Reading order

1. [When fan-out on write becomes too expensive](01-why-unified-write-fails.md)
2. [Author timelines and per-post distribution mode](02-author-timeline-and-pattern-solidification.md)
3. [Merging and paginating a hybrid feed](03-mixed-reading-and-paging.md)
4. [Migration, switching and failure from 05 to 06](./04-migration-switching-and-failure-from-05-to-06.md)
5. [When to shard a hybrid feed](05-signal-for-entering-shard-expansion.md)

## What carries over from version 05

- Post/Follow is the fact and FeedItem is the derived index.
- Outbox, Topic, Worker, DLQ and `follow_id` remain unchanged.
- Regular authors continue to use fan-out on write.

## What this version adds

- Author Timeline enters the online reading path;
- Author `WRITE / READ` Distribution mode and mode_version;
- Distribution_mode is fixed when Post is created;
- Two-way merge/dedupe of FeedItem and Author Timeline;
- Hysteresis and migration verification for mode switching.

## What this version deliberately excludes

- Do not split all fact databases into distributed SQL at once;
- No complete virtual shard routing and cross-shard migration;
- No persistent cache version system and Full Reconciliation platform;
- Does not add Likes or any product features.

[Return to evolution route](../README.md)
