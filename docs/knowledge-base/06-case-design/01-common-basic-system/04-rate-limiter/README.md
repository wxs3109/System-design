# Design a rate limiter

Start with one token bucket. Then share a regional allowance across gateways, serialize competing checks and decide what happens when the counter store is unreachable.

Start with the assumptions here. Follow the [design walkthrough](01-rate-limiter-the-main-line-of-progressive-design.md), then try the [closed-book exercises](02-rate-limiter-review-and-practice.md).

Optional: [Algorithm and atomic implementation](optional/optional-algorithm-and-atomic-implementation.md) and [Rules and interface semantics](optional/optional-rules-and-interface-semantics.md). See the [Parking Lot](PARKING-LOT.md) for when to extend the design.

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Learning contract](#1-learning-contract) |
| Estimation | [Counter traffic and memory](01-rate-limiter-the-main-line-of-progressive-design.md#5-sharding-and-hot-counter-keys) |
| API and Data Model | [Decision contract](01-rate-limiter-the-main-line-of-progressive-design.md#1-the-rate-limit-decision-contract); [Rules and counters](#3-core-model) |
| High-Level Architecture | [Local and shared limits](#4-target-architecture-map); [Where to run the check](01-rate-limiter-the-main-line-of-progressive-design.md#3-sharing-a-regional-quota-across-gateways) |
| Deep Dive | [Token bucket](01-rate-limiter-the-main-line-of-progressive-design.md#2-token-buckets-for-rate-and-burst-limits); [Atomic decisions](01-rate-limiter-the-main-line-of-progressive-design.md#4-atomic-check-and-debit) |
| Trade-offs and Extensions | [Failure policies](01-rate-limiter-the-main-line-of-progressive-design.md#6-failure-policies-for-the-shared-limiter); [Rule changes](01-rate-limiter-the-main-line-of-progressive-design.md#7-publishing-versioned-rules) |

## 1. Learning Contract

| Project | Agreement in this case |
|---|---|
| Core Scenario | Before the API request enters the Backend, Allow / Deny is judged based on the trusted User, Tenant or Route dimension |
| Core Guarantee | Within a single Region, the inspection and deduction of shared rules are executed atomically on a single Counter Key |
| Scale Assumptions | Single Region peak 2,000,000 Decision/s; target under 5 ms of P99 latency added by the shared check |
| Precision boundary | Counters are shared within a region. The design does not prevent quota overshoot across regions. |
| Digging deeper | Responsibilities of Local and Shared; Atomic sharing counting; Sharding, Hot Key and fault semantics |
| Clearly not researching | WAF, business risk control, financial quotas, complete multi-tenant products, global strict quotas |

Scale numbers are used to drive architectural reasoning and do not represent a product's public SLA, nor do they replace benchmarking.

## 2. Scope

Core functions:

- Construct a rate limiting key based on trusted fields in User, Tenant, API Key, IP or Route.
- Configure long-term Rate and allowed Burst.
- Atomic completion of limit check and consumption: `ALLOW` or `DENY` is returned when the judgment is successful, `ERROR` is returned when the judgment cannot be trusted; `DENY` returns `retryAfter`.
- Supports single instance protection and single Region shared quota.
- Continue to use the last valid configuration when rule update fails.
- Execute the pre-declared Failure Mode when the Rate Limit Service (RLS) or shared counter store fails.

Out of scope:

- WAF, DDoS cleaning, Bot Detection, identity authentication and business risk control.
- Treat Counter as a billing ledger, inventory or financial limit.
- Strongly consistent quota sharing across Regions.
- Full Policy CRUD, approvals, auditing, RBAC and console.
- Reservation, Outcome Report and Complex Level Quotas.
- Provide cross-Shard All-or-nothing deductions for all rules.

Rate Limiter only determines whether the request can try to enter the Backend, and does not guarantee that the Backend will eventually succeed.

## 3. Core model

| Concept | Meaning |
|---|---|
| Rule | Limit Objects, Algorithms, Rate, Burst and Failure Mode |
| Descriptor | Dimensions that Gateway extracts from authenticated, normalized requests |
| Counter Key | Shared state identity composed of Rule and normalized dimensions |
| Counter | The short-term status of Token Bucket or Window |
| Decision | `ALLOW` / `DENY` / `ERROR`, Remaining, Retry After and whether a fallback was used |

A typical Key can express `tenant + route + user`, but the original sensitive value should not directly become the indicator label. The key must come from the authentication result or the registered Route Template, and the client header cannot be blindly trusted.

## 4. Target architecture map

```mermaid
flowchart TB
    Client --> Gateway["API Gateway"]
    Gateway --> Local["Local Limiter"]
    Local --> RLS["Rate Limit Service"]
    RLS --> Snapshot["Rule Snapshot"]
    RLS --> Redis[("Shared Counter Store")]
    RLS --> Gateway
    Gateway -->|ALLOW| Backend
    Gateway -->|DENY| Rejected["HTTP 429"]

    Operator --> Control["Control Plane"]
    Control --> PolicyDB[("Policy Store")]
Control -->|Publish immutable snapshot|RLS
```

## 5. The boundary between Local and Shared

| Level | Function | Not guaranteed |
|---|---|---|
| Local Limiter | Protect the current Gateway instance without network calls | The total number of multiple instances does not exceed the business quota |
| Regional Shared Limiter | Multiple Gateways share the same Region's Counter | A strict global quota across regions |

The RLS in the diagram can also run as gateway middleware or a sidecar. Local versus shared describes **who spends the quota**, not where the code runs: Local protects instances and fault degradation, and Shared executes unified business quotas. When increasing the number of Gateways, the total Local quota may increase with the number of instances, and it cannot be called a Region quota.

## 6. Core invariants

1. Counter Key can only be constructed from trusted, normalized fields.
2. The replenishment, checking, subtraction and saving of the same Counter must be executed atomically.
3. No quota will be consumed when Denying; the retry time is calculated by the same atomic decision.
4. Local Allow does not mean Shared Allow; only after passing both levels can you enter Backend.
5. Expanding the Local Limiter instance cannot be misunderstood as increasing the Region business quota.
6. Ordinary rule version updates should not unintentionally reset existing Counters.
7. Separate the Source of Truth of rule data and short-term Counter.
8. The control plane does not enter the online request path; the data plane retains the last valid snapshot.
9. Failure Mode must be declared in advance and cannot be temporarily guessed when a dependency fails.
10. When using approximate or local budgets, the boundaries of possible overshoots must be clearly defined.

## 7. Completion standards

Check that you can do the following without notes:

- Derive local and shared limits from one token bucket in five minutes.
- Trace one `ALLOW` and one `DENY`.
- Explain why Rate and Burst are expressed separately by Token Bucket.
- Explain why multiple Gateways cannot rely solely on Local Counter.
- Explain why checks and deductions must be atomic.
- Explain what sharding solves and why ordinary sharding cannot solve strict Hot Key.
- Select Failure Mode for normal API and sensitive operations respectively, and explain the cost.
- Explain why rule snapshots, versions and rollbacks should not enter the request path.
- Give at least three trade-offs and make it clear that global quota, financial debit and complete product governance are not within the scope.

For a worked failure analysis, see the [design review](REVIEW.md).
