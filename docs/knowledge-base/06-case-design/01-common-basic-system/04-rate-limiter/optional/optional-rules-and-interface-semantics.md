# Optional: rules and interface semantics

Which fields determine who shares a quota, how a decision is interpreted and whether a retry can consume twice?

## 1. Descriptor and Composite Key

Gateway constructs the canonical descriptor after authentication and routing are complete:

```text
tenant_id = Authenticated tenant
route_id  = POST:/v1/orders
user_id = authenticated user
```

Rule is expressed separately:

- **Conditions**: Which requests match this rule;
- **Key Parts**: The fields according to which the quota will be shared after matching.

For example, all `POST:/orders` requests match, but the Counter Key uses `tenant_id + user_id`, which means that each user in the same tenant has independent traffic limit.

Key constructs must be unambiguous and limited in length. The original IP, User ID, and API Key do not appear directly in the metrics tag; the specific encoding, HMAC, and Redis Key format are an implementation choice.

## 2. Minimum Rule Contract

The core only needs to express:

- Rule ID, matching conditions and counter dimensions.
- Algorithm, rate or window, burst capacity and cost bounds.
- Failure policy and enforcement mode (enforce or shadow).

When the Key field is missing, "Do not match", "Use controlled default values" or "Reject" must be selected in advance, and all missing values cannot be merged quietly into the same Counter.

## 3. Minimum Decision Contract

RLS receives a normalized Descriptor and a positive integer `cost`, and returns:

```text
decision: ALLOW | DENY | ERROR
limit / remaining
retryAfter
ruleId / reason
policyVersion
degraded: true | false
```

The transfer state of the Decision API is separate from the business Decision: a normal calculation of `DENY` can still be a successful RPC/HTTP call; Gateway then converts it to HTTP `429` or gRPC `RESOURCE_EXHAUSTED`. Dependency failure returns Error or explicitly Degraded, and cannot be disguised as ordinary Allow.

## 4. Policy Version and Counter Epoch

- **Policy Version**: Immutable release version of configuration content, used for convergence, interpretation and rollback.
- **Counter Epoch**: Changes only when the business explicitly requires the quota to be reset.

Ordinary text, condition, or limit updates should not create an entirely new Counter just because a new Policy Version is released. Rollback also releases a new monotonically increasing version instead of letting the old Version overwrite the new Version.

## 5. Multi-rule accounting

The request may hit Tenant, Route and User Rule at the same time. The core version uses rule-by-rule independent atomic accounting:

1. The tenant rule allows the request and spends a token.
2. The route rule also allows it and spends a token.
3. The user rule denies it. The overall decision is `DENY`.

The first two debits stand even though the backend sees no request. Independent checks avoid cross-shard transactions, but do not provide all-or-nothing accounting.

If the business cannot accept this, it should refuse to inherit the core implementation and restart the multi-rule transaction design from [Parking Lot](../PARKING-LOT.md).

## 6. Idempotency for retried decisions

RLS may have been deducted but the response timed out, and Gateway retries will deduct it again. High `cost` or auto-retry requests can carry an Idempotency Key, allowing short-term Decision digests to be saved within the same Counter consistency domain.

This increases writes and memory and should not be enabled by default for all normal requests. Deduplication TTL must cover the maximum retry window. The full Redis Slot co-location and Fingerprint contract are not part of the mainline.

## 7. Evaluating rules in shadow mode

A shadow rule reports which requests it would deny without affecting admission. Use a separate counter so the experiment does not spend the live quota.

Measure false rejections and counter cardinality before enforcing the rule. Budget for the extra state and telemetry.

## 8. Stopping point

Explain how a policy update differs from a counter reset. When would you need atomic multi-rule accounting or deduplication of retried decisions?
