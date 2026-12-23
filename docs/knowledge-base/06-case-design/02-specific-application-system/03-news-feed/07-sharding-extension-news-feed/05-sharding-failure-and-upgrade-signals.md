# Sharding failure and upgrade signals

## Sharding failure

If a FeedItem shard stops accepting writes:

1. Pause deliveries to that shard and retain its unfinished batches with retry backoff.
2. Keep healthy shards running. Fence the failed primary and promote a caught-up replica.
3. Resume deliveries gradually. Replay unfinished batches and reconcile the affected time window.

For authoritative Post and Follow shards, reject writes when ownership is uncertain. Never silently drop a change or allow two primaries to accept it.

## New failure modes

- Stale routing sends requests to the wrong shard.
- Bucket migration misses changes made after the snapshot.
- Fan-out completes on only some shards.
- Global averages hide one overloaded shard or lagging replica.

## When to add recovery controls

Sharding allows capacity to be scaled, but with more system components, Silent Missing Writes, cache staleness, DLQ backlogs, and disaster recovery are all more difficult.

Before moving on, explain:

- How to find missing FeedItem or Timeline;
- How to ensure that the cached version does not go backwards;
- How to rate-limit replay and reconciliation;
- How to define cross-region RPO/RTO;
- How to recover from shard, Queue or Redis failures.

[Next: News Feed: production recovery and observability](../08-resumable-production-version-news-feed/README.md)

[Back to the version guide](README.md)
