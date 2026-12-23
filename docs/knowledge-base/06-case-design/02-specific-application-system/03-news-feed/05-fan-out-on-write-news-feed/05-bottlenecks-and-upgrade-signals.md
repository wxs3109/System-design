# Bottlenecks and upgrade signals

## What improves?

- Reading the first page becomes reading in the local order of `user_id`.
- A cache miss no longer requires scanning posts from every author Bob follows. Bob's own follower count affects the cost of distributing a post Bob writes, not the cost of reading Bob's feed.
- Post requests do not wait for follower distribution to complete.
- Outbox and idempotent writing cover the most basic asynchronous reliability.

## New problems brought by Celebrity Account

The average author has 500 followers, and one Post generates about 500 FeedItems. Celebrity Account has 100 million followers, and one Post generates about 100 million writes.

This results in:

- Queue backlog and visible latency increased sharply;
- A large number of writes concentrated on the FeedItem shard;
- Many inactive followers will never read these copies;
- A Celebrity Account consumes most of the distribution resources of the entire system.

## When to introduce hybrid distribution

- Fan-out Latency P99 is dominated by a handful of Celebrity Accounts.
- The number or cost of distribution batches for a single Post exceeds the budget.
- The hot author's Followers partition has difficulty hosting scans.
- A few Celebrity Accounts' single Post distribution costs exceeded budget.

Keep WRITE mode for ordinary posts. For high-fan-out authors, pull new READ posts from the author timeline instead.

[Next: News Feed: hybrid distribution](../06-hybrid-distribution-news-feed/README.md)

[Back to the version guide](README.md)
