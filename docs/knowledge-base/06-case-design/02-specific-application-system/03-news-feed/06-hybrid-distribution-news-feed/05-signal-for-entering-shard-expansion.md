# When to shard a hybrid feed

Hybrid distribution limits the cost of a single high-fan-out post. It does not increase the capacity of any one database.

## Signals for sharding

- The capacity utilization of a Post, Follow, FeedItem or Timeline single cluster is close to the preset safety threshold;
- The write throughput of a single primary partition reaches the upper limit;
- There is a persistent hot key in Followers or FeedItem;
- Data retention and replication costs require independent expansion by partition;
- The fault domain of a single cluster is too large and the blast radius needs to be reduced.

## Worked decision: cluster saturation or a hot key?

Suppose the primary sustains 60,000 writes/s at the latency target. Peak traffic reaches 54,000 writes/s, above a 70% operating limit of 42,000. If writes are spread across many users, moving half the virtual buckets to a second primary would bring each to roughly 27,000 writes/s. Check replication, migration and failover headroom before switching.

If a single follower list accounts for 45,000 writes/s, moving the entire list only relocates the bottleneck. Split that list into buckets first. In both cases, keep the distribution algorithm unchanged.

[Next: News Feed: sharding](../07-sharding-extension-news-feed/README.md)

[Back to the version guide](README.md)
