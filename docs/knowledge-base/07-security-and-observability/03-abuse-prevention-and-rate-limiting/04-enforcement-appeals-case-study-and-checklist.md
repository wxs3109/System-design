# Enforcement, Appeals, Case Study and Checklist

## 1. Enforcement is a system, not an `if`

Detection produces a signal; enforcement changes what an account, device or piece of content may do. Because enforcement affects real customers, it needs the same rigor as any state machine with money attached: explicit states, reasons, audit, reversibility and an appeal path.

```mermaid
stateDiagram-v2
  [*] --> Active
  Active --> Restricted: risk signal (rate cap, no posting links)
  Restricted --> Active: verification passed / timeout
  Active --> Suspended: policy violation confirmed
  Restricted --> Suspended: repeated violation
  Suspended --> UnderAppeal: user appeals
  UnderAppeal --> Active: appeal granted
  UnderAppeal --> Suspended: suspension upheld
  UnderAppeal --> Banned: ban upheld
  Suspended --> Banned: severe violation
  Banned --> UnderAppeal: eligible appeal
  Suspended --> Active: temporary suspension expires
```

Design points:

- **Graduated actions**: rate cap → feature restriction → temporary suspension → permanent ban. Most abuse is stopped by the cheaper steps with fewer false-positive casualties.
- **Scope**: account, device, payment instrument, IP range, content item, tenant. Banning only the account lets the actor sign up again; banning an IP range hits innocent neighbours.
- **Reason codes** for each action (policy, evidence, actor: rule ID, model version, or reviewer).
- **Takedown of content** is separate from account action: remove, restrict visibility, or label. Define notice, appeal and review obligations for the service and jurisdiction. Record the reason and deadline for each decision.
- **Propagation**: enforcement state cached at gateway and services; active sessions revoked (see [Identities, Sessions and Tokens](../01-authentication-and-authorization/01-identities-sessions-and-tokens.md#3-server-side-session)); events published so search, feeds and notifications stop serving the content.
- **Audit**: every enforcement and reversal logged with actor and reason.

## 2. Appeals

- The user gets a notice with category and how to appeal, without revealing detection details.
- Appeals go to a human review queue with SLA; reviewers see evidence and history, but restricted data is masked.
- Outcomes feed back into rule and model tuning; **appeal overturn rate** per rule is one signal of false positives, biased toward users who appeal.
- Rate-limit appeals themselves; they are an abuse surface.

## 3. Case: public API + consumer signup with SMS OTP

Requirements: a consumer app with phone-number signup via SMS OTP, a public developer API with free and paid tiers, recurring credential stuffing and an SMS pumping incident last quarter.

```mermaid
flowchart TB
  U[Clients] --> EDGE["CDN + DDoS + WAF<br/>bot score header"]
  EDGE --> GW["Gateway<br/>per key/tenant quotas"]
  GW --> AUTH["Auth service<br/>login / signup"]
  AUTH --> RISK["Risk service<br/>rules + model"]
  AUTH --> SMS["SMS sender<br/>cost guard"]
  GW --> API[Public API services]
  RISK --> REVIEW["Review queue + appeals"]
  RISK --> ENF[(Enforcement state)]
  REVIEW -->|decision| ENF
  ENF --> GW
```

| Threat | Controls |
|---|---|
| Credential stuffing | Edge bot score; per-username and global failure-ratio limits; breached-password check; step-up MFA on risky login; uniform error response |
| Fake signups | Device attestation, per-device/ASN velocity, phone verification, new-account restrictions (no outbound messages for 24 h) |
| SMS pumping | Per-destination-country allowlist and limits, per-number-prefix velocity, global daily SMS cost cap with alert, challenge before send, prefer email or passkey where possible |
| API overuse | Token bucket per key (free: 10 r/s, paid: 100 r/s), monthly quota metered from usage events, 429 with `Retry-After` |
| L7 flood | Edge rate rules per IP/ASN, cached public endpoints, origin cloaking, load shedding for anonymous traffic |
| False positives | Shadow mode for new rules, appeal queue, overturn-rate dashboard |

Fail modes: risk service down → signup falls back to strict static limits and SMS disabled for high-risk countries; rate-limit store down → API Fail Open with local limits, sensitive flows fail closed if a strict local limit cannot be enforced.

## 4. Common mistakes

| Claim | Missing question | What to add |
|---|---|---|
| "Limit 100 requests per IP" | CGNAT users, rotating proxies | Multiple dimensions incl. account and target |
| "Add CAPTCHA to stop bots" | Solving farms, UX cost | Risk-based friction ladder |
| "We have a WAF" | Origin bypass, false positives | Origin cloaking, count-mode rollout |
| "Ban the account" | Re-signup, appeals, propagation | Scoped graduated enforcement + appeals |
| "Rate limiter uses Redis" | What if Redis is down? | Per-flow fail mode |
| "SMS OTP for every signup" | Toll fraud cost | Cost caps, destination limits |

## 5. Design checklist

- [ ] Protected resources and expensive endpoints listed with cost per request.
- [ ] Rate-limit dimensions per endpoint (IP, account, key, tenant, target, cost); values from measured legitimate usage; shadow mode first.
- [ ] Placement decided: edge / gateway / service; fail mode per flow.
- [ ] 429 contract with `Retry-After`; SDK backoff with jitter.
- [ ] Quotas metered and reconcilable for billing.
- [ ] Bot detection signals and friction ladder; verified good bots handled.
- [ ] Login: breached-password check, MFA/passkeys, enumeration-safe responses, target-based limits.
- [ ] DDoS: anycast edge, origin reachable only from edge, cache-key normalization, DNS resilience.
- [ ] Application limits: body size, timeouts, HTTP/2 stream limits, query cost limits.
- [ ] Enforcement state machine with reasons, audit, propagation and appeals.
- [ ] Metrics: block/challenge rate per rule, appeal overturn rate, abuse cost (SMS spend, fraud losses).

## 6. Review questions

- An attacker has 100,000 residential IPs. Which of your limits still work?
- Your rate-limit store fails during a credential stuffing wave. What happens?
- A legitimate partner suddenly triples traffic. How do they find out and what do they do?
- Somebody discovers your origin IP. What stops them?
- A popular user is wrongly suspended by a new rule. How fast is it noticed and reversed?
