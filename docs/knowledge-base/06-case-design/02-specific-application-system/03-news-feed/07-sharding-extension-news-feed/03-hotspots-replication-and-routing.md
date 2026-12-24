# Hotspots, replication and routing

## Virtual bucket

The client does not know the physical shard directly. The logical key is first mapped to a large number of virtual buckets, and then the shard map points to the physical shard:

```mermaid
flowchart LR
  n0["logical key"]
  n1["virtual bucket"]
  n2["physical shard group"]
  n0 --> n1 --> n2
```

Move some buckets when expanding to avoid re-hashing all data.

## Types of hotspots

### Hot Post

A large number of homepages read the same post_id. Post text uses local cache, Redis, and read-only replicas; the Post Store is accessed only on cache misses.

### Hot Followers

Partition large follower lists into buckets. Authors in READ mode avoid scanning the full list on each new post.

### Hot Author Timeline

Many followers read the same author timeline. Cache recent entries, coalesce misses and use replicas within the lag budget. Keep the persistent timeline as the ordering reference.

### Hot FeedItem Users

The FeedItem partition of a small number of high-profile users is more read- and write-heavy. Use a read replica and head cache, and add a time bucket only for a very large history. They cannot be easily separated by random salt, otherwise the home page will have to be fully fan-in every time.

## Replication

Each shard group has one primary and its replicas. Replicas are used for high availability and read scaling, but replication latency must be factored into feed freshness monitoring.

## Handling stale routes

Shard Router caches shard map with version number. Refresh map after receiving MOVED / stale-route; cannot retry old shards indefinitely. Use the last known persistent map in the event of a control plane failure to avoid random routing.

[Back to the version guide](README.md)
