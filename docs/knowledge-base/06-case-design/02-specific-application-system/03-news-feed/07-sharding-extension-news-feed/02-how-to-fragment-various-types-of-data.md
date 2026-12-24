# Choosing shard keys by access pattern

## Shard table

| data | type | Partition key | reason |
|---|---|---|---|
| Post | Facts | post_id hash; create another author index | Distribute posts independently of author popularity |
| Follow | Facts | follower_id | Keep each reader’s follow intervals together |
| Following | Derived | follower_id | Home page answer "Who do I follow" |
| Followers | Derived | followee_id + bucket | Partition large follower lists across multiple buckets and page through each bucket during fan-out |
| FeedItem | Derived | user_id; add a time bucket only for a very large history | One partition answers the home page read |
| Author Timeline | Derived | author_id + time bucket | READ Author reads by time |
| Mode | Control plane | author_id | Check when Post is created |
| Fan-out Job | Task | job_id | Batch progress and retries |

### Why not shard Post by author?

The feed already has post IDs. Hashing `post_id` lets the service route each lookup directly and batch IDs by shard. A separate Author Timeline groups IDs by `author_id` for time-range reads. Sharding Post by `author_id` instead keeps one author's history together, but a busy author concentrates load and an ID-only lookup needs routing information. Neither choice eliminates a single viral post's hot key; cache the post itself.

## Follow both directions

Follow Store is the Source of Truth. Following and Followers are Derived Indexes in two query directions, not two independent facts.

Follower Bob follows Alice:

```text
Follow Store: shard(hash(Bob))
Following:    partition(Bob)
Followers:    partition(Alice, bucket(hash(Bob)))
```

If the indexes disagree, use the active `follow_id` in the Follow store.

## FeedItem

The unique key is still `(user_id, post_id)` and the read order is still `(rank_time DESC, post_id DESC)`. A time bucket, if used, only controls the physical partition size, and Feed Query merges the same sort key across adjacent time buckets.

The bucket is determined by the Post's rank_time, so retries of the same `(user_id, post_id)` always fall into the same bucket; otherwise the unique constraint degenerates into "unique within each bucket".

## Cross-shard idempotence and unique constraints

After Post is sharded by post_id, `UNIQUE(author_id, idempotency_key)` of 01 cannot be executed globally by a single Post shard. Add Idempotency Store:

```text
(author_id, idempotency_key) → post_id, request_hash, status
```

It is sharded by author_id and uses a restorable state machine:

1. Conditional writing creates `PENDING(author_id, key, request_hash, post_id)`;
2. Use the reserved post_id to write the target Post shard;
3. After the Post and local Outbox are successfully committed, the reserved record will be marked COMMITTED;
4. Retries with the same key and the same request_hash continue to complete the same post_id;
5. The same key but different content returns 409;
6. Scan records that have been PENDING for a long time: if the Post already exists, add COMMITTED, otherwise use the original post_id to retry writing.

There are no global transactions between the Idempotency Store and the Post shard, so the state machine must be able to recover from any downtime. Post_id cannot be reassigned after PENDING times out, otherwise the same request may create two Posts.

Follow is sharded by follower_id, and all followees of the same follower are in a logical partition, so conditional writing can ensure that each pair of users can have at most one `unfollowed_at IS NULL` current cycle.

## Fan-out batch

Coordinator first reads Followers in pages, and then groups them according to `feed_shard(user_id)`. A batch only writes to one target shard, and a single shard failure will not require all followers to be retried.

[Back to the version guide](README.md)
