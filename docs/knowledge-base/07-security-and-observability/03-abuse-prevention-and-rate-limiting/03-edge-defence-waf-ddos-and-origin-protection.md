# Edge Defence: WAF, DDoS and Origin Protection

## 1. What problem this solves

A distributed denial-of-service attack can exceed any single data centre's capacity. The only scalable defence is to absorb and filter traffic at a globally distributed edge (anycast CDN / DDoS scrubbing network) and make sure the origin is **not reachable any other way**.

## 2. Attack classes

| Layer | Examples | Volume | Defence |
|---|---|---|---|
| L3/L4 volumetric | UDP floods, reflection/amplification (DNS, NTP, memcached, CLDAP) | Up to multi-Tbps | Anycast absorption, upstream scrubbing, drop non-service protocols |
| L4 protocol / state exhaustion | SYN floods, connection floods | High packet rate | SYN cookies, stateless edge proxies, connection limits |
| L7 application | HTTP floods, HTTP/2 Rapid Reset (CVE-2023-44487), expensive search queries, cache-busting query strings | Lower bandwidth, high cost per request | WAF/rate rules, bot scoring, caching, challenges, request cost limits |
| Application logic | Slowloris, large uploads, regex DoS, GraphQL deep queries | Few requests | Timeouts, size limits, query cost analysis |

## 3. Architecture

```mermaid
flowchart LR
  A[Attack + real traffic] --> AC[Anycast edge PoPs<br/>DDoS absorption]
  AC --> WAF[WAF + bot management<br/>rate rules]
  WAF --> CACHE[CDN cache]
  CACHE -- authenticated origin pull --> LB[Origin load balancer<br/>accepts only edge]
  LB --> APP[Application]
  X[Direct-to-origin attacker] -. blocked .-> LB
```

Key decisions:

- **Origin cloaking**: origin accepts traffic only from the edge — allowlisted edge IP ranges plus authenticated origin pulls (mTLS client cert from the CDN or a signed header). Otherwise attackers who discover the origin IP (old DNS records, email headers, certificate transparency) bypass everything.
- **Cache as defence**: cacheable responses are served from PoPs at near-zero origin cost. Normalize cache keys (ignore unknown query params) so attackers cannot bust the cache. See [CDN and edge delivery](../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md).
- **Static stability under attack**: pre-provisioned capacity plus autoscaling with a cost cap; autoscaling into an L7 flood just moves the problem to your bill.
- **DNS** must be on a resilient, anycast provider too; DNS is a common target. See [DNS and global traffic entry](../../04-Infrastructure-Components/01-dns-and-global-traffic-entry/README.md).

## 4. WAF

A Web Application Firewall inspects HTTP requests against rules:

- **Managed rule sets** (OWASP Core Rule Set, vendor rules) for injection, XSS, known CVEs. Useful as virtual patching while code is fixed.
- **Custom rules**: geo, ASN, path, header, rate-based rules.
- **Modes**: count/log → challenge → block. Roll out new rules in count mode and watch false positives.
- A WAF is **not** a substitute for secure code (parameterized queries, output encoding). It is a coarse, bypassable filter that buys time.

## 5. Application-level DoS controls

Even with an edge, each service should bound the cost any one request can impose:

| Control | Example |
|---|---|
| Request size limits | Body ≤ 1 MB, headers ≤ 16 KB |
| Timeouts | Header read timeout (Slowloris), total request deadline |
| HTTP/2 limits | Max concurrent streams, reset-rate limits (Rapid Reset mitigation) |
| Query cost | GraphQL depth/complexity limits, max page size, search query timeouts |
| Expensive endpoint isolation | Separate pools/bulkheads for export, search, report generation |
| Load shedding by priority | Drop anonymous/low-priority traffic first under overload |

These connect directly to [Bulkhead, circuit breaker and graceful degradation](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md).

## 6. Waiting rooms for legitimate surges

Ticket releases and flash sales look like DDoS from real users. A **virtual waiting room** at the edge admits users at a controlled rate with signed admission tokens, protecting checkout and inventory while staying fair (FIFO or randomized lottery). See [Ticket booking](../../06-case-design/02-specific-application-system/08-ticket-booking/README.md).

## 7. Attack-time runbook

1. Confirm: is it attack or organic surge (marketing event, viral link)? Check referrers, geography, ASN mix, cache hit ratio.
2. Identify the layer and the targeted endpoint.
3. Turn on stricter modes: under-attack challenge mode, rate rules for the hot path, block offending ASNs/countries if business allows.
4. Protect the origin: shed non-critical features, serve stale cache, raise cache TTLs.
5. Communicate status; record timeline for the postmortem.

## 8. Failure modes

- Origin reachable directly → edge bypassed.
- WAF rule false positive blocks checkout → always ship rules in count mode first, with per-rule block metrics.
- Edge provider outage → single-vendor dependency; consider multi-CDN for top-tier services, with DNS failover tested.
- Challenge pages break API clients and mobile apps → API traffic needs Token-based rules, not browser challenges.

[Previous section: Bots, Credential Stuffing, Spam and Fraud](02-bots-credential-stuffing-spam-and-fraud.md) · [Return to the entrance of this chapter](README.md) · [Next section: Enforcement, Appeals, Case Study and Checklist](04-enforcement-appeals-case-study-and-checklist.md)
