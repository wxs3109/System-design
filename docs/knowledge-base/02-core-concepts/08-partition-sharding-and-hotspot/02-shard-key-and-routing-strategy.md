# Shard Keys and Routing Strategies

## Evaluating a shard key

The **shard key** is the field that decides where a row lives. Compare three candidates for the *posts* of our social network. At peak there are 40,000 profile views per second (the newest posts of one person) and 2,000 new posts per second. We have eight shards.

| Question | By time (one shard per month) | By `post_id` | By `author_id` |
|---|---|---|---|
| How many shards does a profile view ask? | One or more, going back month by month | All eight | **One** |
| Do new posts spread? | No. All 2,000 go to the current month | Yes | Yes, over many authors |
| Can one shard get too much? | Always the newest | Rarely | Yes, with a very famous author |

By `post_id`, 40,000 profile views become 320,000 queries. By `author_id` they stay 40,000. So choose `author_id`, and remember its weak point.

Check one more thing: **does every important request know the key?** Somebody opens a link that contains only the `post_id`. Where is the post? You need a small table `post_id → author_id`, or you put the number of the partition into the `post_id`.

## Routing strategies

How do you get from the key to the machine?

### Hash sharding

```mermaid
flowchart LR
    K["user_id 4711"] -->|"hash % 1,024"| P["Partition 417"] -->|"table"| S["Machine 9"]
```

The hash mixes everything well, so neighbors land in different places. This is good for "give me user 4711". It is bad for "give me all users from A to C", because they are everywhere. And the hash spreads *users*, not *work*: one very active user is still in one partition.

### Range sharding

| Names | Machine |
|---|---|
| A up to E | 1 |
| F up to L | 2 |
| M up to Z | 3 |

"All users from A to C" asks one machine. If a range becomes too large, cut it in two. The weak point: if the key always grows, such as a time or a counter, all new rows go to the last range. Then one machine does all the writing.

### Directory-based sharding

Keep a list: customer 17 is on machine 4. Every customer can be moved alone, and a very large one gets a machine of its own. The price is the list itself. Everybody needs it, so keep a copy in each server, and make sure that an old copy does no harm (see below).

### Composite sharding

One key is sometimes too large. A chat group with ten million messages does not fit well in one partition. Then use two parts: `(group_id, month)`. Each month is its own piece. Reading the newest messages asks one piece. Searching a whole year asks twelve.

## Consistent hashing with virtual nodes

### Why `hash mod N` moves almost everything

With `node = hash(key) mod N`, changing N changes the answer for most keys. Take eight keys whose hashes are 10, 23, 37, 44, 62, 75, 81 and 94. Going from three nodes to four, only 37 and 62 give the same remainder. Six of the eight keys must move. On average, going from N to N + 1 nodes leaves only about 1 key in N + 1 where it was.

Fixed partitions with a table, described under [hash sharding](#hash-sharding), avoid this. **Consistent hashing** is another way. It needs no table with an entry for each partition: every node calculates the owner from a short list of points.

### The ring

Treat the hash range as a circle, here 0 to 99. Put each node at a point on it. A key belongs to the first node at or after its hash. Past 99, continue from 0.

With A at 20, B at 50 and C at 85, add node D at 70:

| Key hash | 10 | 23 | 37 | 44 | 62 | 75 | 81 | 94 |
|---|---|---|---|---|---|---|---|---|
| Owner before | A | B | B | B | C | C | C | A |
| Owner after | A | B | B | B | **D** | C | C | A |

Only keys after 50 and up to 70 change their owner. One key moves instead of six. If D is removed again, they go back to C. On average, a new node takes 1/(N + 1) of the keys, and no key moves between two old nodes.

The new owner is only a calculation. The data still has to be copied before D can answer. See [moving a partition](03-rebalancing-migration-and-failure.md).

### Virtual nodes

One point per node has two problems. The gaps are uneven, so some nodes own far more keys than others. And D took all its data from C, while A and B got no relief.

So give each machine many points, called **virtual nodes**: `hash("A-1")`, `hash("A-2")` and so on. Each machine then owns many small pieces of the circle. In a simulation of ten nodes, the largest owner held about 29% of the ring on average with one point per node, and about 12% with 100 points. A fair share is 10%.

A new machine now takes small pieces from many others, and they share the work of copying. When a machine fails, its pieces go to many others, too. A stronger machine can get more points. The price is a longer list and more small pieces to keep track of.

### Choosing replicas on the ring

To keep three copies, start at the key and walk forward until you have found three **different machines**. Suppose the next points are `A-7`, `A-2`, `B-5`, `C-1`. The copies go to A, B and C. If you simply took the first three points, two copies would be on A, and one broken machine would lose both. With several zones, choose machines in different zones as well.

Two limits. **Hot keys stay hot:** the ring spreads keys, not requests. And **a table is often simpler:** if the number of machines almost never changes, you do not need a ring.

## News Feed access patterns

One system can need several keys, one for each table. Choose by the question that is asked most often:

| Table | Most frequent question | Key | What gets harder |
|---|---|---|---|
| Posts | The newest posts of this author | `author_id` | Finding a post by its number |
| Follows | Whom does Ana follow? | `follower_id` | "Who follows Ana?" needs a second table, sorted the other way |
| Finished feeds | Ana's feed | `viewer_id` | One post is written to many shards |
| Likes | How many likes has this post? | `(post_id, part)` | The total must be added up |

A second table is a second write. If it is updated a little later, the two can differ for a while, and something must [compare and repair](../06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md#reconciliation-catches-failures-that-retries-miss) them.

## Global uniqueness

Two people want the name `ana`. Users are divided by `user_id`, so the two requests go to shards 2 and 5. Each shard has a unique index on the name. Each one looks at its own rows, finds no `ana`, and says yes.

A unique index covers only its own shard. So all requests for the *same name* must reach the same place. Create a small table of names, divided by `name`: first claim the name there, and then create the user.

## Routing versions

Partition 417 moved from machine 9 to machine 12. One server still has the old table and sends a write to machine 9. What should happen?

| Machine 9 | Result |
|---|---|
| Saves the write | Lost. Nobody reads there any more |
| Knows that it is not the owner, and answers "ask again, table version 58" | The server gets the new table and sends the write to machine 12 |

So the *destination* must check. It is not enough to tell all clients about the change, because a request may already be on its way. The next lesson shows how to make this check safe during a move.
