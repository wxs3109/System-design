# Rate Limiting Dimensions, Algorithms and Quotas

## 1. What problem this solves

Rate limiting serves three distinct goals, and conflating them produces bad limits:

| Goal | Question | Typical limit |
|---|---|---|
| **Overload protection** | Will the service fall over? | Global/instance concurrency, load shedding by priority |
| **Fairness** | Will one tenant starve the others? | Per tenant / per API Key rate and concurrency |
| **Abuse prevention** | Is this actor attacking or misusing? | Per IP, account, device, target, action |

Overload protection belongs with backpressure and load shedding ([Queueing, backpressure and overload protection](../../02-core-concepts/02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md)). This article focuses on fairness and abuse.

## 2. Dimensions

Limit on several keys at once; a request must pass all of them.

| Dimension | Catches | Weakness |
|---|---|---|
| Source IP / subnet (/24 IPv4, /64 IPv6) | Single-host floods, naive scripts | NAT and carrier-grade NAT share IPs; residential proxies rotate them |
| User / account | Abusive logged-in users | Attackers create many accounts |
| API Key / OAuth client | Excessive integration traffic | Key sharing |
| Tenant | Noisy neighbour | Needs sub-limits per user inside tenant |
| Device fingerprint / session | Account rotation from one device | Spoofable, privacy constraints |
| **Target** (e.g. username being logged into, phone number receiving SMS) | Distributed attacks against one victim | Can lock out the legitimate user |
| Resource / route | Expensive endpoints | Requires stable route templates |
| **Cost** (weighted units) | Cheap vs heavy requests | Requires cost model |

The target dimension matters: credential stuffing from 50,000 IPs at one request each defeats per-IP limits, but a per-username failure limit (with care for lockout abuse) still sees it.

## 3. Algorithms (summary)

| Algorithm | Behaviour | Use |
|---|---|---|
| Token bucket | Rate `r`, burst `b` | Default for APIs |
| Leaky bucket / queue | Smooth output | Shaping toward fragile downstream |
| Fixed window counter | Simple, boundary burst of 2× | Coarse daily quotas |
| Sliding window log / counter | Exact with a complete log, approximate with bucketed counters | Login attempts, abuse counters |
| Concurrency limit | Max in-flight requests | Expensive or long requests |
| Adaptive (AIMD, gradient) | Limit follows latency | Overload protection |

Compare atomic updates, hot keys and failure policies in the [Rate Limiter progressive design](../../06-case-design/01-common-basic-system/04-rate-limiter/01-rate-limiter-the-main-line-of-progressive-design.md).

## 4. Token bucket and sliding window, step by step

Use one small example: an address-lookup API with a limit per API key.

### Token bucket

A bucket holds at most `b` tokens and gains `r` tokens per second. A request spends one token, or more if it is expensive. Without enough tokens, it is rejected. `r` sets the long-term rate and `b` sets the allowed burst.

No timer is needed to add tokens. Store two values per key, `tokens` and `last_refill`, and calculate the refill when a request arrives:

```text
tokens = min(b, tokens + r × (now − last_refill))
last_refill = now
if tokens ≥ cost: tokens = tokens − cost; allow
else: reject; retry after (cost − tokens) / r seconds
```

With `r = 2` and `b = 10`:

| Time | Tokens after refill | Requests arriving | Result | Tokens left |
|---|---|---|---|---|
| 0 s | 10 | 8 | 8 allowed | 2 |
| 1.5 s | 2 + 2 × 1.5 = 5 | 6 | 5 allowed, 1 rejected | 0 |
| 60 s | min(10, 0 + 2 × 58.5) = 10 | 1 | allowed | 9 |

The rejected client can retry after (1 − 0) / 2 = 0.5 s. `Retry-After` takes whole seconds, so send 1. The cap matters at 60 s: without it, the idle key would have saved 117 tokens. Over any period of `T` seconds, one bucket allows at most `b + r × T` requests, so at most 30 in 10 seconds.

A bucket idle for `b / r` seconds (5 s here) is full again, the same as a new one. After that time its stored state can expire.

### Sharing one bucket between gateways

If four gateways each keep their own bucket, one key can get up to four times the limit. Keep the bucket in shared storage so that every gateway uses the same numbers.

That creates a race. Two gateways both read one remaining token, both allow a request and both write zero. The whole sequence (read, refill, check, spend, save) must be **one atomic operation** in the store, for example a short script that the store runs without interleaving other commands. Use the store's clock, because gateway clocks differ. Each check now costs a network round trip. [Section 8](#8-fail-open-or-fail-closed) covers what to do when the store is unavailable.

### Fixed window and its boundary burst

Count requests per key and clock minute. Reject when the count passes the limit, and let old counters expire. An atomic "add one and return the new count" is enough, so this is the simplest algorithm.

The weakness is at the boundary. With a limit of 100 per minute, a client sends 100 requests at 12:00:58 and 100 more at 12:01:01. Each minute is within its limit, but the service received 200 requests in about three seconds.

### Sliding window counter

Keep the counters for the current and the previous window, and estimate the last 60 seconds:

$$
estimate = current + previous \times \frac{window - elapsed}{window}
$$

Suppose the previous minute had 80 requests, the current one has 30, and 24 seconds have passed. The last 60 seconds still cover 36 of the previous minute's 60 seconds, so its weight is 36 / 60 = 0.6:

30 + 80 × 0.6 = 78

One more request makes 79, below the limit of 100, so allow it. As with the token bucket, the check and the increment must be one atomic operation.

The formula assumes the earlier requests were evenly spread. If all 80 came in the last ten seconds of the previous minute, the true count is 110, not 78. A sliding log stores a timestamp for every request and counts exactly, but its memory grows with the limit.

### Which to choose

| Need | Choice | State per key |
|---|---|---|
| Allow short bursts, hold a long-term rate | Token bucket | Two numbers |
| "At most N in the last minute", small error accepted | Sliding window counter | Two counters |
| The exact count matters and the limit is small | Sliding window log | One timestamp per request |
| A coarse limit where a double burst is harmless | Fixed window | One counter |

None of these algorithms caps the work already in progress. If each request runs for 30 seconds, add a concurrency limit. Do not use an approximate counter as a billing record; see [quotas](#6-quotas-vs-rate-limits).

With a fixed window, a gateway may also remember locally that a key is over the limit until the window ends, which saves many calls to the store. With a token bucket, remember it only until the next token arrives.

## 5. Placement

```mermaid
flowchart LR
  C[Client] --> E["CDN / Edge<br/>per-IP coarse, bot score"]
  E --> G["Gateway<br/>per key / tenant / route"]
  G --> S["Service<br/>per business action / target"]
  S --> D[("Downstream<br/>concurrency limit")]
```

- Edge: drop floods before they cost origin capacity; limits are approximate (per PoP).
- Gateway: authenticated identity known; most API quotas live here.
- Service: only the service knows "this is the 5th password reset for this email in an hour" or "this order uses scarce inventory".

## 6. Quotas vs rate limits

- **Rate limit**: short window (per second/minute), protects capacity, resets quickly.
- **Quota**: long window (per day/month), tied to plan and billing, needs durable accurate counting and often a usage dashboard.

Quotas should be metered from an event stream (usage events → aggregation), reconciled for billing, and used for warnings. A strict hard cap needs an atomic reservation or check-and-consume step before accepting work. An asynchronous meter alone can overshoot. Accuracy requirements differ: a rate limit may be approximate; a billable quota must be reconcilable.

## 7. Response contract

Tell clients what happened and when to retry:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 12
Content-Type: application/problem+json

{"type":"https://api.example.com/errors/rate-limited",
 "title":"Rate limit exceeded",
 "status":429}
```

- Return `429` for a caller-specific rate limit. Use `Retry-After` to communicate a delay. Document any additional quota headers and their units.
- `503` for server overload rather than client over-use.
- Clients must back off with jitter; your SDKs should do this by default, otherwise a limit produces a retry storm ([Timeout and safe retry](../../02-core-concepts/06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md#exponential-backoff-with-jitter)).
- For abuse, **do not** reveal exact thresholds to suspicious traffic; silent slow-down (tarpitting) or a challenge may be better than an explicit 429.

## 8. Fail open or fail closed?

When the rate-limit store is unavailable:

| Endpoint | Choice | Reason |
|---|---|---|
| Normal read APIs | Fail Open with local per-instance limits | Availability over precision |
| Login, signup, SMS, password reset | Fail Closed or strict local limit | Abuse cost is high, attack may coincide with outage |
| Paid third-party calls | Fail Closed | Direct money loss |

## 9. Failure modes

- Limits keyed on IP behind a proxy using the proxy's IP — all users share one bucket. Derive client IP only from trusted `X-Forwarded-For` hops.
- Lockout as a weapon: per-account hard lockout lets an attacker lock any user out. Use progressive delays and challenges instead of hard locks, and allow login from known devices.
- Limits set without data: measure p99 legitimate usage per dimension first, then set limits with headroom and run in **shadow (log-only) mode** before enforcing.
- One global limit for all routes lets cheap routes starve expensive ones or vice versa; use cost-weighted units.
