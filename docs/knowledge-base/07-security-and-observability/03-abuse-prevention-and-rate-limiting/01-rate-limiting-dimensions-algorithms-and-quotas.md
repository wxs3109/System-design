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
| API Key / OAuth client | Integrations over-using | Key sharing |
| Tenant | Noisy neighbour | Needs sub-limits per user inside tenant |
| Device fingerprint / session | Account rotation from one device | Spoofable, privacy constraints |
| **Target** (e.g. username being logged into, phone number receiving SMS) | Distributed attacks against one victim | Can lock out the legitimate user |
| Resource / route | Expensive endpoints | — |
| **Cost** (weighted units) | Cheap vs heavy requests | Requires cost model |

The target dimension matters: credential stuffing from 50,000 IPs at one request each defeats per-IP limits, but a per-username failure limit (with care for lockout abuse) still sees it.

## 3. Algorithms (summary)

| Algorithm | Behaviour | Use |
|---|---|---|
| Token bucket | Rate `r`, burst `b` | Default for APIs |
| Leaky bucket / queue | Smooth output | Shaping toward fragile downstream |
| Fixed window counter | Simple, boundary burst of 2× | Coarse daily quotas |
| Sliding window log / counter | Accurate rolling rate | Login attempts, abuse counters |
| Concurrency limit | Max in-flight requests | Expensive or long requests |
| Adaptive (AIMD, gradient) | Limit follows latency | Overload protection |

Implementation details — Redis Lua scripts, local+global hybrid counters, consistency vs latency, failure behaviour — are in the [Rate Limiter progressive design](../../06-case-design/01-common-basic-system/04-rate-limiter/01-rate-limiter-the-main-line-of-progressive-design.md).

## 4. Placement

```mermaid
flowchart LR
  C[Client] --> E[CDN / Edge<br/>per-IP coarse, bot score]
  E --> G[Gateway<br/>per key / tenant / route]
  G --> S[Service<br/>per business action / target]
  S --> D[(Downstream<br/>concurrency limit)]
```

- Edge: drop floods before they cost origin capacity; limits are approximate (per PoP).
- Gateway: authenticated identity known; most API quotas live here.
- Service: only the service knows "this is the 5th password reset for this email in an hour" or "this order uses scarce inventory".

## 5. Quotas vs rate limits

- **Rate limit**: short window (per second/minute), protects capacity, resets quickly.
- **Quota**: long window (per day/month), tied to plan and billing, needs durable accurate counting and often a usage dashboard.

Quotas should be metered from an event stream (usage events → aggregation), reconciled for billing, and enforced with a soft limit (warn) and hard limit (block). Accuracy requirements differ: a rate limit may be approximate; a billable quota must be reconcilable.

## 6. Response contract

Tell clients what happened and when to retry:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 12
RateLimit-Policy: "default";q=100;w=60
RateLimit: "default";a=0;w=12
Content-Type: application/problem+json

{"type":"https://api.example.com/errors/rate-limited","title":"Rate limit exceeded","status":429}
```

- `429` with `Retry-After` (RFC 9110 / RFC 6585). The `RateLimit` / `RateLimit-Policy` header fields are still an IETF HTTPAPI Internet-Draft (draft-ietf-httpapi-ratelimit-headers-12, Nov 2026), not an RFC; parameter names changed between versions (older drafts and many implementations use `r`/`t` or `X-RateLimit-*`), so document which you emit.
- `503` for server overload rather than client over-use.
- Clients must back off with jitter; your SDKs should do this by default, otherwise a limit produces a retry storm ([Timeout and safe retry](../../02-core-concepts/06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md)).
- For abuse, **do not** reveal exact thresholds to suspicious traffic; silent slow-down (tarpitting) or a challenge may be better than an explicit 429.

## 7. Fail open or fail closed?

When the rate-limit store is unavailable:

| Endpoint | Choice | Reason |
|---|---|---|
| Normal read APIs | Fail Open with local per-instance limits | Availability over precision |
| Login, signup, SMS, password reset | Fail Closed or strict local limit | Abuse cost is high, attack may coincide with outage |
| Paid third-party calls | Fail Closed | Direct money loss |

## 8. Failure modes

- Limits keyed on IP behind a proxy using the proxy's IP — all users share one bucket. Derive client IP only from trusted `X-Forwarded-For` hops.
- Lockout as a weapon: per-account hard lockout lets an attacker lock any user out. Use progressive delays and challenges instead of hard locks, and allow login from known devices.
- Limits set without data: measure p99 legitimate usage per dimension first, then set limits with headroom and run in **shadow (log-only) mode** before enforcing.
- One global limit for all routes lets cheap routes starve expensive ones or vice versa; use cost-weighted units.

[Return to the entrance of this chapter](README.md) · [Next section: Bots, Credential Stuffing, Spam and Fraud](02-bots-credential-stuffing-spam-and-fraud.md)
