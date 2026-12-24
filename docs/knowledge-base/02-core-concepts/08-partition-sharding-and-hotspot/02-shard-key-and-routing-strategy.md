# Shard Keys and Routing Strategies

## Evaluating a shard key

1. **Locality:** how many shards does a frequent query touch?
2. **Cardinality:** are there enough distinct values to distribute work?
3. **Load:** how skewed are requests, bytes and CPU time?
4. **Invariants:** can one shard enforce the required transactions, order and uniqueness?
5. **Stability:** how often does ownership change?
6. **Routing:** can the request supply the key without another lookup?

## Routing strategies

### Hash sharding

```mermaid
flowchart LR
    K[User ID] --> H[Hash bucket] --> P[Virtual partition] -->|Placement map| S[Physical shard]
```

Hashing works well for point lookups across many keys. Keep the bucket count independent of the machine count. Range scans may need scatter-gather, and one busy user still maps to one partition.

### Range sharding

| Key range | Destination |
|---|---|
| `A` up to but not including `F` | Shard 1 |
| `F` up to but not including `M` | Shard 2 |
| `M` onward | Shard 3 |

Contiguous ranges support scans and splits. Monotonic IDs concentrate new writes in the last range. A hash prefix spreads those writes but forces scans to merge buckets. Time buckets alone do not spread simultaneous writes to the newest bucket.

### Directory-based sharding

Look up `tenant_id` in a versioned placement directory. Large tenants can move independently or remain in permitted regions. Cache a validated routing snapshot and enforce ownership at the destination so an outdated mapping cannot enable two writers.

### Composite sharding

`(tenant_id, bucket)` spreads large tenants; `(conversation_id, time_bucket)` bounds the size of conversation history. Queries and transactions may span buckets. Define the bucket rule in stable metadata rather than letting clients choose it independently.

## Consistent hashing with virtual nodes

### Why `hash mod N` moves almost everything

With `node = hash(key) mod N`, changing N changes the answer for most keys. Take eight keys whose hashes are 10, 23, 37, 44, 62, 75, 81 and 94. Going from three nodes to four, only 37 and 62 give the same remainder. Six of the eight keys must move. On average, going from N to N + 1 nodes leaves only about 1 key in N + 1 where it was.

Fixed hash buckets with a placement map, described under [hash sharding](#hash-sharding), avoid this. Consistent hashing is another way: every node computes the owner from a short list of points, without a stored entry for each bucket.

### The ring

Treat the hash range as a circle, here 0 to 99. Put each node at a point on it. A key belongs to the first node point at or after its hash. Past 99, continue from 0.

With A at 20, B at 50 and C at 85, add node D at 70:

| Key hash | 10 | 23 | 37 | 44 | 62 | 75 | 81 | 94 |
|---|---|---|---|---|---|---|---|---|
| Owner before | A | B | B | B | C | C | C | A |
| Owner after | A | B | B | B | **D** | C | C | A |

Only keys between 50 and 70 change owner, so one key moves instead of six. Removing D sends that range back to C. In general, a node joining N others takes about 1/(N + 1) of the keys, and no key moves between the existing nodes.

The new owner is only a calculation. The data still has to be copied before D serves it. See [rebalancing](03-rebalancing-migration-and-failure.md).

### Virtual nodes

One point per node has two problems. The gaps are uneven, so some nodes own far more keys than others. Also, D took all its data from C and gave A and B no relief.

Give each physical node many points, called virtual nodes: `hash("A-1")`, `hash("A-2")` and so on. Each node then owns many small ranges. In a simulation of ten nodes, the largest owner held about 29% of the ring on average with one point per node, and about 12% with 100 points. A fair share is 10%.

A joining node now takes small ranges from many nodes, which share the copying work. When a node fails, its ranges spread over many survivors. A larger machine can receive more points. The cost is a longer list of points and more small ranges to copy and track.

### Choosing replicas on the ring

To keep three copies, start at the key and walk forward until you have found three **different physical nodes**. Suppose the next points are `A-7`, `A-2`, `B-5`, `C-1`. The replicas are A, B and C. Taking the first three points would put two copies on A, and one machine failure would lose both. If nodes are spread over zones, also skip nodes in a zone already used while other zones remain.

Any node that knows the ring can accept a request, find the replicas and forward the call. That node coordinates the request: it waits for the required number of replies, as in [read and write quorums](../03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#leaderless-replication-and-quorum-intersection). Nodes holding different versions of the ring can disagree about the owners, so ring changes need [versions](#routing-versions) too.

Some stores instead give each partition a **consensus group**. Its replicas run an agreement protocol such as Raft: they elect a leader, and a write is committed once a majority has stored it. This gives each partition one order of writes, but replicas cut off from the majority cannot commit new ones.

### Limits and when not to use it

- **Hot keys stay hot.** The ring spreads keys, not requests. All requests for one popular key still go to the same few replicas.
- **Range scans are poor.** Neighbouring keys land on unrelated nodes, so a scan by date or name must ask many nodes.
- **Fixed buckets may be simpler.** If you already run a control plane that stores a placement map, buckets are easy to inspect and move one at a time.
- **A small, stable cluster may not need it.** If the node count almost never changes, or a managed database does the partitioning, do not build a ring.

## News Feed access patterns

| Data | Key | Benefit | Cost |
|---|---|---|---|
| Post | `author_id` or `post_id` | Local author timeline or direct post lookup | The other access path may need an index. |
| Follow edge | `follower_id` | List accounts a user follows | Listing followers needs a reverse index. |
| Feed inbox | `viewer_id` | Page one viewer's feed locally | Heavy writes for active viewers |
| Like count | `(post_id, bucket)` | Spread popular post updates | Exact totals require aggregation. |

A reverse index adds writes. If it updates asynchronously, budget for stale results and repair.

## Global uniqueness

A unique index on every shard is insufficient if two shards can accept the same value. Route the unique value to one authority, conditionally create it in a registry or allocate disjoint namespaces. Random generation reduces collision probability but does not enforce uniqueness without a collision check and retry.

## Routing versions

Return a recognizable stale-route response with the new version or refresh instructions. Bound internal forwarding to prevent loops. Fence old writers at cutover: refreshing a client cache alone does not protect against in-flight requests.
