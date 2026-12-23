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
