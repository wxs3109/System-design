# Abuse Prevention and Rate Limiting

Every public system is used by people who are not your intended users: scrapers, credential stuffers, spammers, fraudsters, competitors, and volumetric attackers. Abuse prevention protects **availability** (capacity is finite), **integrity** (fake accounts, fake reviews, fraud) and **cost** (expensive endpoints, SMS, GPU). It is layered: cheap filters at the edge, smarter decisions closer to the business.

Answers in this chapter:

- Which dimensions to limit (IP, user, Token, tenant, resource, cost) and which algorithm and placement fit;
- How quotas differ from rate limits, and how to tell well-behaved clients what to do;
- How bots, credential stuffing, scraping, spam and fraud are detected and slowed;
- How WAF, CDN and DDoS protection absorb attacks before they reach your origin;
- How bans, takedowns and appeals work as an operational and product process.

## Chapter Navigation

1. [Rate Limiting Dimensions, Algorithms and Quotas](01-rate-limiting-dimensions-algorithms-and-quotas.md)
2. [Bots, Credential Stuffing, Spam and Fraud](02-bots-credential-stuffing-spam-and-fraud.md)
3. [Edge Defence: WAF, DDoS and Origin Protection](03-edge-defence-waf-ddos-and-origin-protection.md)
4. [Enforcement, Appeals, Case Study and Checklist](04-enforcement-appeals-case-study-and-checklist.md)

The algorithm-level design of a distributed rate limiter (token bucket, sliding window, Redis counters, consistency) is a full case: [Rate Limiter](../../06-case-design/01-common-basic-system/04-rate-limiter/README.md). This chapter treats rate limiting as one tool inside abuse defence.

## One minute judgment method

1. What **resource** is being protected: CPU, a database, a third-party paid API, inventory, user attention, money?
2. Who is the **abuser**, and what identifier do they control cheaply (IP, account, device, card)? Limit on dimensions that are expensive for them to rotate.
3. What is the **cost per request** for you versus the attacker? Defend the asymmetric endpoints first (login, signup, search, SMS, checkout, export).
4. Where is the **cheapest point to drop** bad traffic: CDN, gateway, service, or async review?
5. What does a **false positive** cost — a blocked customer — and how do they recover?

## Core trade-offs

| Layer | Strength | Blind spot |
|---|---|---|
| Network / DDoS scrubbing | Absorbs Tbps-scale floods | No application context |
| CDN / WAF rules | Cheap per request, global | Rule-based, bypassable, false positives |
| Gateway rate limiting | Knows API Key, user, route | Shared counters, cost of state |
| Service / business rules | Knows the business action and history | Runs after request cost is paid |
| Async risk scoring / review | Rich features, ML, humans | Latency; damage may already be done |

## A principle

Make abuse **expensive for the attacker and cheap for you**. Limits on identifiers the attacker gets for free (IPs from residential proxies, new accounts) slow them only a little; limits on scarce identifiers (verified phone, payment instrument, account age, reputation) and progressive friction (challenges, delays) change the economics.

Related: [API Gateway](../../04-Infrastructure-Components/03-api-gateway/README.md), [CDN and edge delivery](../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md), [Queueing, backpressure and overload protection](../../02-core-concepts/02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md).
