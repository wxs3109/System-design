# Why scale reads after protecting writes?

## Observed stress from the first version

After protecting acknowledged writes, the next bottleneck is computing a personalized feed on every read:

- The number of feed reads is usually much higher than the number of posts.
- Home page query needs to check Follow and Post, CPU and disk reading increase with the amount of data.
- Slow read queries compete with posts and follow updates on the primary database.
- Readers often refresh the first page, so caching it briefly can help.

## Why not go to the message queue immediately?

The current pressure is read contention on the primary. A replica and cache are smaller changes than materializing every home feed:

- Fact table and SQL semantics remain unchanged;
- The write path does not introduce asynchronous consistency;
- No FeedItem cleanup, retry and Reconciliation issues;
- The team can start by establishing replica latency, cache hit rate, and slow query monitoring.

## Goals of this version

| Goals | Judgment methods |
|---|---|
| Writing is not hindered by slow queries on the homepage | Primary database CPU, number of connections and writing P99 stable |
| Home page capacity can be increased horizontally | Throughput increases after adding API instances and read replicas |
| Cache failure can be tolerated | Limit Origin QPS when Redis fails to prevent traffic from overwhelming the database |
| Pagination remains stable | Using `(created_at, post_id)` cursor |

## Remaining limits

The first page is still calculated at request time. Adding copies can only increase resources, but cannot eliminate the workload of each JOIN.

[Back to the version guide](README.md)
