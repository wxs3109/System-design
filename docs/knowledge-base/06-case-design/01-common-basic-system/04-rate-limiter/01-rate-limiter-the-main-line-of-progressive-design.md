# Rate Limiter: progressive design

For each change, explain:

> Pressure or failure → Why the current solution fails → Minimum new mechanism → Guarantee obtained → Cost and boundary

Limit sustained traffic and bursts for each trusted `tenant + route` in one region. One decision updates one shared counter. Cross-counter transactions, global quotas and billing ledgers are separate designs.

## 1. The rate-limit decision contract

Rate Limiter is located between Gateway and Backend. Its core operations are:

```mermaid
flowchart LR
  n0["CheckAndConsume(descriptor, cost)"]
  n1["ALLOW | DENY | ERROR"]
  n0 --> n1
```

- `ALLOW`: This Cost has been consumed and Gateway can continue to request.
- `DENY`: The quota is insufficient, no Cost is consumed, and `retryAfter` calculated for the same decision is returned.
- `ERROR`: No credible conclusion can be drawn and Gateway enforces a pre-stated failure strategy; it is not a plain `DENY`.

The descriptor must come from the authentication result and the normalized route, and the Tenant Header self-reported by the client cannot be directly trusted. Rule determines which dimensions are used to form the Counter Key; Key expresses "who shares a bucket", not some Redis string format.

Counter is an expirable flow control state, not an inventory, balance, or billing ledger. Rate Limiter only determines whether you can try to access the Backend, and does not guarantee that the business request will ultimately succeed.

For example, match `POST /orders` and key the counter by `(rule_id, tenant_id, route_id)`. A per-client rule substitutes a verified API key ID or trusted source IP for the tenant. A fixed window also needs a window number. On `DENY`, return HTTP `429` with `Retry-After` in seconds. If exposing `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`, define the units and reset time for that rule; a continuously refilling bucket has no fixed window boundary.

## 2. Token buckets for rate and burst limits

### Pressure

First there is only one Gateway Process. The goal is to allow the long-term rate $r$ while absorbing normal short-term bursts $B$.

Fixed Window is very simple, but the quota of two windows may be used up near the window boundary; when each window is limited to $L$, nearly $2L$ requests may be passed in a short period of time.

A sliding log counts timestamps in the last minute exactly but stores one per admitted request. A sliding counter estimates that count with two buckets: 15 seconds into a minute, add 75% of the previous minute to the current count. This assumes evenly spread arrivals. Here the contract explicitly permits a burst, so choose a token bucket: constant state per key and a separate burst limit.

### Minimal mechanism

Keep one bucket per counter key. Capacity is $B$ tokens and the refill rate is $r$ tokens per second. Admit a request only if the bucket covers its entire cost.

Refill lazily on each request. Keep the previous balance and refill timestamp. Use monotonic owner time $t$, never earlier than the previous timestamp:

$$
T_{now}=\min\left(B,\ T_{old}+r(t-t_{old})\right)
$$

The capacity cap prevents an idle bucket from accumulating an unlimited burst.

If $T_{now}\ge cost$, debit the cost and return `ALLOW` in the same critical section; otherwise, return `DENY` without debiting. In both cases, the new $(T,t)$ must be saved back.

- $r$ determines the long-term average rate.
- Over any interval $\Delta t$, admitted cost is bounded by $B+r\Delta t$ for one uninterrupted bucket. This is a token budget, not a request count when costs vary.
- `cost` allows different requests to consume different quotas.

### Guarantees, costs and limitations

- Within a single process, the replenishment, check and deduction of the same bucket are executed atomically and will not be negative due to concurrency.
- Local judgment has no network dependencies, but the status only belongs to the current Process; when restarting to a full bucket, an additional Burst will be obtained.
- It protects one instance and does not commit to the combined credit of multiple instances.

Expire an idle bucket only after it could refill from empty ($B/r$ seconds at a positive rate). Expiring sooner gives a returning client free tokens. Read [Algorithms and Atomic Implementation](optional/optional-algorithm-and-atomic-implementation.md).

## 3. Sharing a regional quota across gateways

### Pressure

Gateway scales to $N$ instances. If each instance is configured with `100 req/s`, the total upper bound will increase with the number of instances:

$$
R_{total}\le N\times100\ \text{req/s}
$$

Dividing the credit evenly by the number of instances is also unstable: scaling, traffic skew, and failover can all cause false rejections or quota overshoot. Sticky Routing can only reduce drift, not eliminate these changes.

### Minimal mechanism: Regional Shared Limiter

```mermaid
flowchart LR
    G1["Gateway 1"] --> RLS["Rate Limit Service"]
    G2["Gateway 2"] --> RLS
    GN["Gateway N"] --> RLS
    RLS --> Store[("Shared Counter Store")]
```

1. Gateway constructs a Descriptor from the trusted context.
2. Stateless RLS matches Rule and constructs Counter Key.
3. Shared Store saves the authoritative Counter of the Key in this Region.
4. Gateway calls Backend only if the Shared Decision is `ALLOW`.

The original Local Limiter can be retained, but its responsibility becomes instance protection and rapid peak clipping; its `ALLOW` cannot bypass Shared Decision.

**Placement is separate from sharing.** A stateless regional Rate Limit Service (RLS) gives all gateways one policy implementation. It can scale independently of the gateways.

If the extra hop threatens the 5 ms budget, run the check in gateway middleware or a sidecar. This removes the call to the RLS, not the round trip to the shared counter store. Another gateway may have just spent the last token, so each check must consult and update the same counter. Each gateway instance now manages its own rule snapshot and store connections, not its own quota.

### Guarantees, costs and limitations

- Adding a Gateway will no longer increase the Region sharing quota.
- Each time sharing judgment increases network calls in the same Region, RLS and Store enter the critical path of latency and availability.
- Currently only a single Region is guaranteed; when two Regions maintain buckets respectively, the global total may still double.

## 4. Atomic check and debit

### Pressure

When there is only one Token left in the bucket, two RLS instances may be executed at the same time:

1. A reads one remaining token.
2. B also reads one before A updates the bucket.
3. Both store zero and return `ALLOW`. Two requests spend the same token.

A separate read and write can overspend the allowance. A process-local lock cannot coordinate independent rate limiter instances.

### Minimal mechanism: atomic decision-making by Counter Owner

Route each counter key to one authoritative owner. In a single atomic operation, read the bucket, refill it using owner time, check the cost, debit only on `ALLOW` and save the new state. Return the remaining tokens and, on denial, the earliest retry time.

A Redis Lua script can serialize the decision for one key. Alternatives include DynamoDB conditional writes with retries or a sharded in-memory service that serializes requests at each owner. Compare latency, durability and operating costs. Losing a counter can refill a bucket early, so use volatile storage only if the contract allows temporary quota overshoot. A strict quota needs durable state and safe failover.

### Guarantees, costs and limitations

- Within a healthy Owner, concurrent Decisions for the same Key have an authoritative order.
- Atomicity only covers one Counter Key and does not automatically cover multiple rules or multiple shards.
- All operations of a single Key pass through the same sequence point, which will form an upper limit for Hot Key.
- When the Store has deducted but the response is lost, retry may conservatively repeat consumption; if the business cannot accept it, introduce [Decision Idempotence](./optional/optional-rules-and-interface-semantics.md) as needed, and do not build a complete deduplication system by default.

## 5. Sharding and hot counter keys

### Pressure 1: The total operation volume exceeds the single Owner

The peak value is $Q$ Decision/s. Each Decision in the core contract updates a Counter, so:

$$
Q_{store}\approx Q
$$

If a future request independently executes $k$ decisions, it will be enlarged to about $kQ$. This estimate is used to determine whether to scale out, not to guess the exact number of nodes.

For example, 1 M requests/s matching 1–3 rules means 1–3 M decisions/s. At a measured 100 k atomic checks/s per shard, the 2 M/s baseline needs at least 20 evenly loaded shards before headroom. Separately, 100 M active counters at 100 B each need about 10 GB before replication and allocator overhead. Throughput can force sharding even when memory fits.

### Minimal mechanism: sharding by Counter Key

- Stateless RLS scales out.
- Make stable routing for normalized Counter Key and distribute different Keys to different Shards.
- The same Key always goes to an authoritative Owner, preserving single Key atomicity.
- The number of Shards and instances are determined by the actual state size, hotspot distribution and stress testing.

This allows parallel processing by evenly distributed different Counters, but introduces routing, rebalancing, and local failure complexity.

### Pressure 2: A strict Counter becomes a Hot Key

If the Hot Key arrival rate is $\lambda_{hot}$, the single Owner processing capability is $\mu_{owner}$, when:

$$
\lambda_{hot}>\mu_{owner}
$$

Adding normal Shards doesn't help either, since strictly Counter still requires an authoritative order.

The core solution only does three things:

1. Gateway uses loose Local Bucket to first reject obvious overload; Local `ALLOW` still has to go through Shared Limiter.
2. Isolate known Hot Keys/Hot Tenants into independent resource pools to protect common Keys.
3. Set bounded concurrency and queuing for RLS to allow hotspots to fail quickly instead of exhausting global resources.

The backend needs its own [concurrency limit](../../../02-core-concepts/02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md): 100 admitted requests/s at 2 s each means about 200 in flight. A CPU-heavy route with only 50 slots can overload without violating its rate limit.

Isolation reduces the fault domain but does not increase the upper limit of strict hot keys. If the business is willing to use bounded quota overshoot in exchange for throughput, then reopen the Token Lease from [Parking Lot](PARKING-LOT.md).

## 6. Failure policies for the shared limiter

### Pressure

When RLS times out, the Store is unavailable, or Shard is failing over, Gateway does not know how many tokens are left in the shared bucket. Waiting or retrying indefinitely will propagate dependency failures to Gateway and Backend.

### Minimal mechanism: Each type of rule declares Failure Mode

| Pattern | Gateway Behavior | What to Keep | What to Give Up |
|---|---|---|---|
| Fail-closed | Reject promptly with `503` | No new admissions while the decision is unknown | Business availability |
| Fail-open | Bypass the shared check | Business availability | Upper bound of sharing quota during failure |
| Local fallback | Use conservative per-instance Local Bucket | Bounded instance protection | Exact Region total |

The choice depends on the business cost of admitting excess traffic versus rejecting valid traffic: expensive or irreversible operations tend to Fail-closed; ordinary APIs can use a local fallback; Fail-open only when Backend can protect itself.

For an availability-first read API with independent backend protection, fail open on a store timeout, mark the decision degraded and alert on the bypass rate. Resume shared checks on recovery; do not claim the regional quota held during the outage.

Call paths should also use short timeouts, limited retries, and bounded concurrency, and differentiate between `DENY`, `ERROR`, and degraded passes. Dependency failures cannot be disguised as user oversubscription.

### Guarantees, costs and limitations

Timeouts bound the cost of waiting. Failing closed sacrifices availability; failing open or falling back to local buckets sacrifices exact regional enforcement. Local counts cannot reconstruct every shared decision after recovery.

## 7. Publishing versioned rules

### Pressure

Static configuration requires a restart to be modified; field-by-field updates will cause RLS to see mixed versions, and out-of-order propagation may cause old rules to overwrite new ones.

### Minimal mechanism: immutable version snapshot

```mermaid
flowchart TB
    Admin --> CP["Policy Control Plane"]
    CP --> DB[("Policy Store")]
CP -->|Version Notice| RLS1["RLS 1"]
CP -->|Version Notice| RLS2["RLS 2"]
RLS1 -->|Pull full snapshot| DB
RLS2 -->|Pull full snapshot| DB
```

- Control Plane verifies and persists immutable Rule Snapshot.
- RLS pulls the complete version and atomically replaces the memory pointer after successful verification.
- Only newer versions will be accepted; rollback releases to newer higher versions.
- Control Plane does not enter Decision Path; continues to use Last Known Good in case of failure.
- Policy Version and Counter Epoch are separated, and the quota cannot be reset accidentally when publishing ordinary rules.

### Guarantees, costs and limitations

A single Decision only sees a complete snapshot, old notifications cannot regress the configuration, and short-term control plane failures do not block online traffic. The trade-off is that there is a propagation window between instances; the core only requires a convergence SLO to be declared and does not roll out approvals, canary, RBAC, or audit platforms.

## 8. Final architecture and invariants

```mermaid
flowchart TB
    Client --> Gateway
    Gateway --> Local["Local Protection"]
    Local --> RLS["Stateless RLS"]
    RLS --> Shards[("Counter Shards")]
    RLS --> Hot[("Hot Key Isolation")]
    Gateway -->|Shared ALLOW| Backend

    Admin --> CP["Policy Control Plane"]
CP -.Immutable Snapshot.->RLS
```

| Component | What pressure is introduced | What is not responsible for |
|---|---|---|
| Local Protection | Instance overload and rapid peak clipping | Region precise quota |
| Stateless RLS | Unified decision-making for multiple gateways | Save authority Counter |
| Counter Shards | Total QPS exceeds single Owner | Global ledger, cross-Key transactions |
| Hot Key Isolation | A single Key slows down other traffic | Let a strict single Key expand infinitely |
| Policy Control Plane | Dynamic Rules and Error Release | Participate in Online Decision |

Six invariants must be maintained:

1. Counter Key comes from trusted, standardized attributes.
2. A local `ALLOW` does not bypass a required shared check.
3. The replenishment, checking, deduction and saving of the same Counter are completed atomically by the authoritative Owner; `DENY` does not consume the quota.
4. Sharding expands different Keys without changing the serial upper limit of strict Hot Keys.
5. Declare how each failure policy affects availability and quota accuracy.
6. Rule uses a complete monotonic version snapshot; normal release does not reset the Counter.

## 9. Verify and stop

Minimal validation only covers core promises:

- Stable flow, burst, depletion and replenishment of a single bucket.
- Shared Limit does not increase with the number of instances under multiple Gateways.
- No quota overshoot occurs when a large number of concurrent users compete for the last few tokens.
- Sharding and isolation show expected differences between uniform keys and single hot keys.
- User-visible results of three Failure Modes when RLS/Store fails.
- Continue to use the correct version despite bad snapshots, out-of-order versions and control plane failures.

The minimum metrics are Decision's QPS, P99, `ALLOW/DENY/ERROR/DEGRADED`, Store latency and errors, Shard/Hot Key load, and configuration version and age. Raw User ID, IP or API Key are not directly used as high-cardinality metric labels.

Try the [review exercises](02-rate-limiter-review-and-practice.md). Optional: [Algorithm and atomic implementation](optional/optional-algorithm-and-atomic-implementation.md) and [Rules and interface semantics](optional/optional-rules-and-interface-semantics.md). See the [Parking Lot](PARKING-LOT.md) for when to extend the design.
