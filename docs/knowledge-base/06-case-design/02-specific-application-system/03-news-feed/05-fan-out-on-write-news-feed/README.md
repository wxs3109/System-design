# News Feed: fan-out on write

> At roughly 10 million daily active users, reuse the validated outbox and indexes. Move a small share of reads from the join to precomputed FeedItems, then expand after validation.

## Reading order

1. [Why precompute home feeds?](01-why-pre-generate-feeds.md)
2. [Follow intervals and the FeedItem data model](02-data-model-and-feeditem.md)
3. [FeedItem backfill, cutover and reliability](03-feeditem-backfill-cutover-and-reliability.md)
4. [Home feed reads and follow intervals](./04-home-page-reading-and-attention-semantics.md)
5. [Bottlenecks and upgrade signals](05-bottlenecks-and-upgrade-signals.md)

## What this version adds

- Added FeedItem to save homepage candidate Post IDs by user.
- Reuse Post Outbox, PostEvents and Followers Index from 04.
- Added Fan-out Job, FanoutBatch Queue and Worker.
- Follow migrates from "current row + created_at" to explicit `follow_id` for each interval.
- The homepage gets the ID from FeedItem and then reads the Post text in batches.

## What this version deliberately excludes

- All authors still use WRITE. READ mode for high-fan-out accounts comes later.
- No two-way merge of Author Timeline and FeedItem.
- No distribution mode switching.
- Global sharding, cached versions, and full recovery platforms will not be implemented; these will be left until 07–08.

## Design summary

Posts and Outboxes are saved simultaneously, the author's Followers are read in the background, and FeedItems are written idempotently for each follower; reading the home page therefore becomes a single-user partition query.

[Return to News Feed evolution path](../README.md)
