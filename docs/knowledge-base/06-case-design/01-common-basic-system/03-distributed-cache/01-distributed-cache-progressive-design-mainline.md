# Distributed Cache: Progressive design

For each change, explain:

> Pressure or failure → Why the current solution fails → Minimum new mechanism → Guarantee obtained → Cost and boundary

Assume a single region and point lookups by key. Every value can be rebuilt from an external source of truth. Sessions, locks and quota counters require separate contracts.

## 1. The cache is a disposable copy

The caller relies on only three logical operations:

```text
GET(key)             → HIT(value) | MISS | ERROR
SET(key, value, ttl) → STORED | ERROR
DELETE(key)          → APPLIED | ERROR
```

- `HIT` means that the current Owner returns a copy that has not yet expired, which does not mean that it must be the latest business fact.
- `MISS` may come from unwritten, expired, phased out, restarted, or Failover; the caller does not rely on the specific cause.
- Timeout or `ERROR` means the result is unknown and cannot be disguised as ordinary `MISS` and then infinitely returned to the source.
- `SET` success means that the current Owner has accepted single Key writing. There is no guarantee that the Entry will be retained until TTL, nor will it still exist after Failover.
- `DELETE` only invalidates the cached copy and does not replace the business deletion of Source of Truth.

Key must contain the necessary Namespace, Tenant, Object ID and Schema Version, and be standardized. Value has an upper limit on size; the cache is oriented to known Key searches and does not provide business queries that rely on full Key Scan.

The first invariant is this: clearing the entire cache will only degrade performance or availability, not permanently lose business facts.

## 2. Single node: first make repeated reads cheaper

### Pressure

A Service reads the same batch of data repeatedly, the read load or latency of the Source Database is close to the upper limit, and the business allows staleness within a clear range.

### Minimal mechanism

```mermaid
flowchart LR
    Service --> Cache["In-memory Cache Node"]
    Service -->|MISS / bounded fallback| Origin[("Source of Truth")]
```

Cache Node saves `key → value + expireAt` in the in-memory index. A typical read is:

1. Service uses the copy directly when executing `GET`; `HIT`.
2. When `MISS`, the Origin is read within the independent return-to-origin budget.
3. Try `SET` after Origin is successful; failure of Cache Fill does not change the success of this authoritative read.

The write path first submits the Source of Truth, and then invalidates the relevant cached Entry. Successful business writing only means that the authoritative fact has been submitted, but does not mean that all caches are updated immediately. For complete Cache-Aside orchestration, see [Cache Read Link](../../../05-general-design-patterns/01-cache-read-path/).

### Limited memory: TTL and Eviction

Continuous `SET` will eventually run out of memory, so a single node will need from the start:

- `expireAt`: No longer returns normally after expiration, limiting the return time of Entry from the time of Fill.
- Eviction: Remove low-value entries in advance when the memory reaches the Watermark for capacity management.
- Write access: limit Key/Value size; non-critical Fill can be rejected when pressure is out of control.

TTL alone cannot prove a bound on staleness. Account for late fills and invalidation delays separately. Choose an eviction policy based on access patterns and origin cost. Exact global LRU requires an update on every `GET`, so caches often approximate recency or frequency.

### Guarantees, costs and limitations

- A hit only requires one memory access, and repeated reads no longer all reach Origin.
- Cache adds Staleness and a new runtime dependency.
- TTL does not promise that Value will be kept until expiration; Eviction can make it become `MISS` earlier.
- The database write and cache fill are not atomic. A late fill can briefly restore an old value. This design accepts bounded staleness. For stricter requirements, see [cache and source data boundaries](./optional/optional-cache-and-source-data-boundaries.md).

## 3. Shard by key when one node reaches capacity

### Pressure

Assume the number of active Entries is $N_{active}$, and the average serialized Value size is $B_{value}$:

$$
M_{payload}=N_{active}\times B_{value}
$$

When $N_{active}=10^9$, $B_{value}\approx2\ \text{KB}$, only the Value Payload is about $2\ \text{TB}$, not counting Key, metadata, replicas, fragments and safety margin. A peak of $5{,}000{,}000$ GET/s may also exhaust single-node network or operation throughput first.

At a hit rate near 100%, the peak response payload bandwidth is roughly:

$$
BW_{read}\approx Q_r\times H\times B_{value}\approx10\ \text{GB/s}
$$

Protocol, key, and replica traffic will continue to amplify it. If any of the working set, operation throughput, and bandwidth exceeds a single node, it is enough to launch sharding; planning cannot be based solely on the number of Entries.

### Minimal mechanism: Logical Partition and Routing Snapshot

```mermaid
flowchart LR
  n0["normalized key"]
  n1["hash"]
  n2["logical partition"]
  n3["current owner node"]
  n0 --> n1 --> n2 --> n3
```

- Different Keys are dispersed into multiple Logical Partitions.
- Metadata Control Plane releases versioned `partition → owner` mapping.
- Cache Client saves the complete and immutable Routing Snapshot and directly accesses the Owner.
- Wrong-owner response triggers refresh Snapshot and bounded retries instead of unbounded forwarding.
- Within a Routing Generation, a Partition has only one valid Owner.

Client-side Routing reduces one proxy jump and is suitable for strict latency goals, but increases the responsibility for SDK and topology refresh; Proxy Routing can be managed centrally at the cost of one more hop and proxy capacity. The mainline chooses the former, as the sharding semantics of both are the same.

### Guarantees, costs and limitations

- The total memory, QPS and bandwidth of different keys can be scaled horizontally.
- Single Key operations are still performed atomically by an Owner.
- Sharding introduces routing, member management and rebalancing; the core does not provide cross-Key transactions.
- Adding ordinary Shards cannot increase the upper limit of a single Hot Key.

## 4. Rebalance without a full cold start

### Pressure

If `hash(key) mod nodeCount` is used, when the number of nodes changes from $N$ to $N+1$, most keys will change Owner. If the new Owner does not have these Entries, the large area `MISS` will turn the expansion into an Origin traffic accident.

### Minimal mechanism: stable mapping and batch rebalancing

1. Key is first mapped to a relatively stable number of Logical Partitions. Member changes only adjust the owners of some Partitions.
2. Control Plane generates a higher Routing Generation and switches Ownership in batches.
3. The new owner backfills on demand by default; at the same time, the concurrency of Origin Fallback and Cache Fill is limited.
4. Continuously observe the Hit Rate, Origin QPS and node load, and suspend subsequent batches when the budget is exceeded.
5. Warm up Top Keys or relocate Value from the old Owner only if the controlled backfill still exceeds the Origin margin.

Cache is not a fact store, so there is no need to relocate all entries for "zero data loss". The safe migration rate depends on spare origin capacity, not on how fast the routing table can change.

### Guarantees, costs and limitations

- Only part of the working set will be cooled during one expansion and contraction, and the cooling speed is controlled by the budget.
- If the control plane fails, clients can keep routing with the last known good snapshot, but cannot safely assign new owners. With the leases introduced in section 5, owners must stop serving when their leases expire.
- Switching Keys may still briefly `MISS`, retry, or see old copies.
- Consistent Hashing, Rendezvous Hashing and Virtual Nodes are just mapping options; comparison and migration details are in [Shard Migration and Hotspots](./optional/optional-shard-migration-and-hotspots.md).

## 5. Asynchronous failover: less downtime, not guaranteed durability

### Pressure

When there are no replicas, an Owner failure can make the entire Partition unavailable or cold at the same time. Entry can be rebuilt, but centralized origin fallback may exceed SLO and Origin capacity.

### Minimal mechanism: Replica and controlled Failover

```mermaid
flowchart TB
    Client --> P["Partition Owner"]
    P -.async copy.-> R["Replica in another failure domain"]
    Authority["Metadata Authority"] -.routing generation.-> Client
    Authority -.ownership lease.-> P
    Authority -.promote.-> R
```

- The Owner of each Partition asynchronously copies the Entry to another Failure Domain.
- The metadata authority serializes ownership changes using increasing generations.
- An owner stops serving when its lease expires. The authority may promote a replica only after the old lease expires or the old owner is reliably fenced.
- On a wrong-owner error, refresh routing and retry against the new owner within the deadline.

If the metadata authority is unavailable, existing owners may serve only until their leases expire. Without a new ownership decision, failover cannot safely proceed.

### Guarantees, costs and limitations

- A warm replica can reduce downtime and cold misses; it cannot guarantee availability.
- The most recent `SET` that the Owner has acknowledged but not yet replicated may be missing, causing a miss or a stale hit.
- If a `DELETE` has not replicated, failover can bring back an old value until expiry or a new invalidation. Preserve the original expiry across replicas.
- Copies consume additional memory and bandwidth; ordinary reads still go to the Owner to maintain a simple single-Key sequence.

If the caller cannot accept recent cache write losses or ephemeral old values, it needs a stronger data contract and cannot treat the asynchronous cache copy as a persistent database.

## 6. Miss amplification and origin protection

### Pressure

For read rate $Q_r$ and hit rate $H$, potential origin traffic before coalescing and shedding is:

$$
Q_{origin}=Q_r(1-H)
$$

At 5 million reads/s, a 99% hit rate leaves 50,000 origin reads/s. A cold start at 80% produces 1 million misses/s, ten times the safe origin fallback budget of 100,000 reads/s.

When the same hot key expires, many Service Instances will also perform the same authoritative read at the same time, forming a Cache Stampede.

### Minimal mechanism

1. Coalesce simultaneous misses for a key into one in-flight origin read per service instance. This is not a fleet-wide limit.
2. Bound fallback rate and concurrency globally, per tenant and per key. When the budget runs out, fail quickly or serve a retained value only within the agreed staleness bound.
3. Add a small amount of Jitter to TTL to avoid a large number of Keys from expiring at the same time.
4. Warm the most popular keys first. Increase the fill rate only while the origin has spare capacity.

### Guarantees, costs and limitations

- Caps on fallback traffic protect the origin during failure and recovery.
- Coalescing adds waiter management; rate limiting and degradation means some requests are slower, fail, or see old values.
- Hit Rate is not an isolated target; it must be observed simultaneously with the Origin QPS, concurrency, and tail latency it produces.

## 7. Hot and large keys: averages hide capacity limits

### Pressure

Uniform Hash can only disperse different keys, but cannot eliminate business access skew:

| Problem | Main bottleneck | Why adding ordinary Shard is not enough |
|---|---|---|
| Hot Partition | One Partition gathers multiple high-frequency keys | New Shard will not automatically move the correct Partition |
| Hot Key | A single Key occupies one Owner's network or QPS | This Key still has only one ordinary Owner |
| Big Key | A single Value takes up too much memory, network or processing time | Hash only changes the position, not the single cost |

### Minimal mechanism

- Hot Partition: Move or split a Logical Partition and verify adjacency load.
- Hot Key: Do request merging and isolation first; use short TTL L1 or explicit hotspot read copy only when there are more reads and less writes and staleness is allowed.
- Big Key: Set the upper limit of Value; split Value only when the call semantics allow it.
- Hot Tenant: Limit Entry, memory, QPS and origin fallback budget to avoid one tenant evicting other tenants' working sets.

L1 caching and read replicas improve read throughput but raise invalidation costs and can extend stale windows. More read replicas do not solve write hotspots: each update still has to propagate.

## 8. Final architecture and invariants

```mermaid
flowchart TB
    Service --> SDK["Cache client: route and coalesce"]
    SDK --> P1["Partition Owner 1"]
    SDK --> PN["Partition Owner N"]
    P1 -.async.-> R1["Replica 1"]
    PN -.async.-> RN["Replica N"]
    Service -->|MISS / bounded fallback| Origin[("Source of Truth")]

    CP["Metadata Control Plane"] -.immutable routing snapshot.-> SDK
    CP -.ownership generation.-> P1
    CP -.ownership generation.-> PN
```

| Mechanism | What pressure is introduced | What is not responsible for |
|---|---|---|
| In-memory Node | Repeated read latency and Origin cost | Saving business facts |
| TTL + Eviction | Freshness and limited memory | Guarantee Entry survives to TTL |
| Key Sharding | Single node memory, QPS or bandwidth limit | Expanding a single Hot Key |
| Routing Generation | Membership and Ownership changes | Make migrations without `MISS` |
| Async Replica | Node failure and centralized return to origin | Zero loss, strong consistency and persistence |
| Coalescing + Fallback Budget | Stampede and Cold Start | Guaranteed latest read or repair Source data |

Ultimately, six invariants must be maintained:

1. Cache can be reconstructed as a whole, and the Source of Truth is always external.
2. `HIT/MISS/ERROR` semantic separation, unknown results will not trigger unbounded return to the source.
3. Within a Routing Generation, each Partition has only one valid Owner.
4. Sharding expands with different Keys; Hot Partition, Hot Key and Big Key are processed separately.
5. Eviction and failover may remove entries before expiry. TTL alone cannot bound staleness from the source commit; asynchronous replication cannot guarantee durability.
6. The recovery speed of rebalancing, Failover and Cold Start is subject to the safe origin capacity.

## 9. Verify and stop

Minimal validation only covers core promises:

- Business facts will not be lost after clearing the Cache, and Origin Fallback will not exceed the budget.
- When concurrent reads, authoritative writes and invalidations are interleaved, the stale window conforms to the statement.
- The total capacity is expanded by sharding under a uniform key; normal addition of shard under a single hot key is invalid.
- During batch expansion, Routing Generation converges and Origin peak value is controlled.
- When the Owner fails before and after asynchronous replication, the recent Entry is allowed to be lost, but Failover and reconstruction can be completed.
- A large number of Keys expiring at the same time, single Key Stampede, Big Key and Hot Tenant will not bring down the overall situation or Origin.

The minimum metrics are `HIT/MISS/ERROR` ratio and latency, memory/QPS/bandwidth per Shard, Eviction and Expiration, Routing Generation distribution, Top Keys, and Origin QPS, concurrency and tail latency generated by Miss. Average hit rate is not a substitute for these distributions.

Try the [review exercises](02-distributed-cache-review-and-practice.md). Optional: [Cache and source data boundaries](optional/optional-cache-and-source-data-boundaries.md) and [Shard migration and hotspots](optional/optional-shard-migration-and-hotspots.md). See the [Parking Lot](PARKING-LOT.md) for when to extend the design.
