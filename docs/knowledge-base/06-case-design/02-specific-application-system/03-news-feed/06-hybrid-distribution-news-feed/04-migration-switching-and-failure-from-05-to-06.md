# Migration, switching and failure from 05 to 06

## Migration steps

1. Verify that the author timeline covers retained historical posts.
2. Backfill retained posts and matching timeline entries with `distribution_mode = WRITE` and an initial `mode_version`.
3. Launch Mode Store, but all authors initially maintain WRITE, and verify the version relationship between Post, Timeline and Mode Store.
4. Feed Query Shadow Read Timeline, compare the mixed results with the original FeedItem results.
5. Select the internal test author to enter READ and continue Shadow Validation.
6. Gradually enable online hybrid reading according to the selected author cohort.
7. Observe read latency, duplication rate, short page rate and missed post sampling post-expansion.

## Rollback

If a timeline is unhealthy, route **future** posts to WRITE where capacity permits. Keep reading existing READ posts from the timeline until they age out. Do not reinterpret published posts or disable hybrid reads while those posts remain eligible.

## New failure modes

| Failure | Impact | Processing |
|---|---|---|
| Mode Store is unavailable | Post does not know which mode to use | It can be used temporarily when there is a recent version-checked durable mode; otherwise the post returns 503 and cannot be randomly selected |
| Timeline Missing Write | READ Post missing | Post→Timeline Reconciliation, before Traffic Cutover Shadow Validation |
| Mode event delay | Query does not know READ interval | Read Authoritative Mode Store and use short TTL cache |
| Two paths overlap | Duplicate Post | post_id deduplication |
| Too many READ authors | Home Read Amplification | Batch, concurrency limit, candidate budget |

## What must survive migration

Post facts remain guaranteed by Post Store. Timeline loss can be rebuilt, but will cause the READ Post to be temporarily invisible until repaired, so Timeline Freshness and differences must be monitored.

[Back to the version guide](README.md)
