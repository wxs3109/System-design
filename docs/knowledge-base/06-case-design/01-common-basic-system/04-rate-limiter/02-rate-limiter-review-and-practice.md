# Rate Limiter: review and practice

Read the [design walkthrough](01-rate-limiter-the-main-line-of-progressive-design.md), then close it and answer from memory.

**Answer checklist:** name the pressure, explain why the design fails, propose the smallest change, state its guarantee and identify its cost or limit.

## 1. Define the contract

Allow five minutes:

1. Describe the responsibilities of Rate Limiter on the request path in one sentence.
2. Explain Rate, Burst and long-period Quota respectively; which two are solved in this main line?
3. What do `ALLOW`, `DENY`, and `ERROR` stand for respectively? Does `DENY` consume quota?
4. Name three responsibilities outside the rate limiter and explain why a counter cannot serve as a billing ledger.

Check your answer: Each decision checks one counter in a single region. Derive its key from a trusted identity and a normalized route. Strict global quotas, billing accuracy and security threat detection are outside this design.

## 2. Rebuild a single-process minimal system

Time limit: 8 minutes. Leave Redis, the RLS and the control plane out of this sketch:

1. Draw `Request → Token Bucket → Backend` in Gateway.
2. Use $r$, $B$ and `cost` to explain refill, admission and rejection.
3. Why may Fixed Window form a short-term spurt close to $2L$ near the boundary?
4. When two requests from the same process compete for the last Token, which piece of logic must be in the same critical section?
5. What are the visible results of restarting Process and initializing it with a full bucket?

Passing criteria: Be able to explain Rate and Burst separately, know that local atomicity only protects one Process, and give at least one test to prove the semantics of buckets.

## 3. Derive the design under pressure

Copy these prompts into your notes. For each one, explain what breaks, the smallest mechanism that fixes it, the guarantee it provides and its cost. Finish the whole exercise before comparing answers.

- [ ] The gateway scales from one instance to many.
- [ ] Two callers compete for the last token.
- [ ] Decision traffic exceeds one owner.
- [ ] One strict key saturates a shard.
- [ ] The shared check times out.
- [ ] Rules change at runtime.

[Compare your answers with the design review](REVIEW.md#pressure-and-response).

## 4. Verify the correctness of the shared count

1. Each Gateway has an independent `100 req/s, burst=200` bucket. How does Fleet's long-term rate and Burst upper bound change when the number of instances is expanded from 2 to 10?
2. Why is Limit divided by the number of instances still affected by scaling, traffic skew, and failover?
3. Write an interleaved sequence in which two RLSs read first and then write, and jointly consume the last Token.
4. What state transitions must be included in an atomic operation? Why is the RLS process not locking enough?
5. What do Local Limiter and Shared Limiter protect respectively? How is the order of requests arranged?

Choose a boundary question: The Store has deducted but the response is lost. Why is it possible to consume again after retrying? Why doesn't strongly consistent storage itself provide request idempotence?

Passing criteria: There is only one authoritative atomic sequence for the same Key; Local `ALLOW` cannot bypass Shared Decision. Growing from 2 to 10 instances raises the fleet limit from 200 to 1,000 req/s and the burst from 400 to 2,000 requests. The optional questions only identify boundaries and do not deploy the duplicate removal system.

## 5. Capacity, Sharding and Hot Key

Assume that the peak value of a single Region is $Q=2{,}000{,}000$ Decision/s, and each Decision in the core contract updates a Counter.

1. Use $Q_{store}\approx Q$ to estimate Store operation volume. If each request in the future performs $k$ decisions independently, why will it be scaled up to about $kQ$?
2. Why fragment by Counter Key instead of randomly scattering requests for the same Key?
3. Ordinary Shard can expand the total throughput, why can't it be split into a strict Hot Key?
4. For Hot Key, what changes do isolation, Local Protection and Token Lease respectively? Which one would change the accuracy contract?
5. Why should the number of nodes not be hard-coded when there is no state size, key distribution and stress test data?

Passing criteria: Able to distinguish between "parallel with different keys" and "authoritative sequence with the same key", and point out that the uniform load test cannot replace the hot key test. Token Lease remains in the [Parking Lot](PARKING-LOT.md).

## 6. Failure and configuration

When the Shared Limiter times out, select `Fail-open`, `Fail-closed` or `Local fallback` for the following scenarios respectively, and write out the user results and lost guarantees:

1. Backend has its own normal read API with overload protection.
2. The call will trigger expensive and unaffordable excess external resources.
3. Ordinary multi-tenants write APIs, hoping to continue limited services when dependencies fail.

Then answer:

4. Why do calls also require short timeouts, bounded retries, and bounded concurrency?
5. Why must `DENY`, `ERROR` and degraded admission be observed separately?
6. What to do when the data plane receives half a snapshot, the old version is late, or the Control Plane is unavailable?
7. Why does a rollback still release a later version? Why should a routine policy update preserve the counter?

Passing Criteria: Failure strategy is determined by business risk; configuration switches with full, immutable, monotonic versions, and Last Known Good is retained. Don’t move on to designing a complete publishing platform.

## 7. Scope decisions

Each question only answers: which core conclusions are reused, which contract is changed, and whether it should be entered into `optional/`, [Parking Lot](PARKING-LOT.md) or an independent case.

1. Requires precise daily API Quota, but accepts window bounds semantics.
2. Multiple rules must be All-or-nothing deducted.
3. The global quota of the three Regions is never allowed to be exceeded.
4. Counter will be directly used as the basis for customer billing.
5. Bots, attack payloads and account takeovers need to be identified.
6. The measured Hot Key exceeds the capability of a single owner, and the caller specifies a maximum quota overshoot.

Compare your reasoning: Long-period Quota changes algorithm semantics; cross-Key transactions and global strict quotas change the consistency range; billing requires reconciliation of ledgers; Bot/WAF are adjacent systems; Token Lease is triggered only when bounded quota overshoot is allowed.

## 8. Ten-minute closed-book oral walkthrough

1. 1 minute: Scenes, Boundaries, and Rate/Burst.
2. 3 minutes: Derivation of Shared Counter and atomic Owner from a single process.
3. 2 minutes: Explain the different upper limits for sharding and strict hot keys.
4. 2 minutes: Compare the three Failure Modes.
5. 1 minute: Explain Rule Snapshot and Last Known Good.
6. 1 minute: Give three trade-offs, a rejected option, and stopping points.

Any mechanism where the reviewer asks "what happens if I delete this?" should be able to point out the specific error result and provide a verification indicator or fault injection method.

Check that you can:

- Explain the pressure that justifies each component.
- Explain what Token Bucket, shared atomic state and single Region quota guarantee respectively.
- Demonstrate concurrent overspending and distinguish between total throughput expansion and Hot Key upper limit.
- Select fallback strategies for specific services and account for lost guarantees during outages.
- Explain why version snapshots do not rely on online control planes.
- Distinguish this design from global quotas, cross-key transactions and billing.

If you can explain the design from memory, revisit it only when requirements or measured bottlenecks change.
