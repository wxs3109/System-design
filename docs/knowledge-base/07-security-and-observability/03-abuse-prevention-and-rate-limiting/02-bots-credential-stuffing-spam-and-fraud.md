# Bots, Credential Stuffing, Spam and Fraud

## 1. What problem this solves

A large share of internet traffic is automated. Some is welcome (search crawlers, monitoring, partner integrations); much is not. The OWASP Automated Threats to Web Applications catalogue names the patterns: credential stuffing, account creation, scraping, scalping, carding, denial of inventory, spamming, ad fraud. Each targets a **business flow**, so defence must understand the flow, not just request rates.

## 2. Threat patterns and where they hit

| Threat | Target flow | Signal | Primary defences |
|---|---|---|---|
| Credential stuffing | Login | Many usernames, high failure ratio, breached-password hits | Per-target limits, bot detection, MFA, breached-password check |
| Fake account creation | Signup | Velocity per device/IP/email domain, disposable emails | Phone/email verification, challenges, reputation |
| Scraping | Catalogue, search, profiles | Sequential IDs, high page depth, no assets loaded | Rate limits, bot score, unguessable IDs, paginate limits |
| Scalping / denial of inventory | Checkout, reservations | Holds without purchase, burst at release | Queue/waiting room, hold timeouts, per-account limits |
| Card testing (carding) | Payment | Many small auths, high decline rate | Velocity per card BIN/account, 3-D Secure, PSP risk |
| Spam / abusive content | Posts, messages, reviews | Content similarity, link reputation, new accounts | Content classifiers, trust levels, rate per account age |
| SMS pumping (toll fraud) | OTP / SMS send | Sends to premium-rate number ranges | Per-destination country limits, allowlists, cost caps |

## 3. Detection signals

Layer signals, from cheap to expensive:

1. **Network**: IP reputation, ASN (data-centre vs residential), TLS fingerprint (JA3/JA4), HTTP/2 fingerprint.
2. **Client**: JavaScript challenge results, browser integrity signals, device attestation on mobile (Play Integrity, App Attest).
3. **Behaviour**: navigation sequence, timing between steps, mouse/touch entropy, failure ratios.
4. **Identity and reputation**: account age, verified phone/email, payment history, prior enforcement.
5. **Graph**: shared devices, cards, addresses or IPs linking many accounts.

Combine signals into a per-request risk score. The following thresholds illustrate a policy, not universal cutoffs.

| Score | Response |
|---|---|
| Below 30 | Allow within normal limits. |
| 30 to below 70 | Request an accessible challenge or step-up authentication. |
| 70 or higher | Restrict the action and log the decision for review. |

Give verified crawlers and partners separate limits. Verify "good bots" by reverse DNS plus forward confirmation or published IP ranges, never by `User-Agent` alone.

## 4. Friction ladder

Increase friction only when the evidence justifies it:

```mermaid
flowchart LR
  A[Allow] --> D[Limit rate]
  D --> C[Challenge]
  C --> S[Step-up authentication]
  S --> B["Block / ban"]
```

- Invisible challenges (proof-of-work, browser checks, Private Access Tokens) can still affect accessibility, battery use and latency. Measure completion rates.
- Shadow actions (accept a spam post but show it only to its author) waste attacker effort without signalling detection — use carefully, with audit, because it confuses honest false positives.

## 5. Credential stuffing defence in depth

- Check new and changed passwords against breached-password corpora (NIST SP 800-63B requires comparing against known-compromised values).
- Offer passkeys; require MFA for risky logins.
- Same response and timing for "unknown user" and "wrong password" (avoid user enumeration; OWASP Authentication Cheat Sheet).
- Limit by target username and by global failure ratio, not just IP.
- Notify users of new-device logins; invalidate sessions after password reset.

## 6. Fraud is a business decision

Fraud systems (payments, promotions, marketplaces) decide under uncertainty with money on both sides: a false negative loses money, a false positive loses a customer. Design pieces:

- **Real-time rules + ML score** on the synchronous path with a strict latency budget (e.g. 50 ms), fail mode defined.
- **Asynchronous review** queue for medium risk; actions can be reversed (hold payout, cancel order).
- **Feedback loop**: chargebacks, user reports and reviewer labels flow back as training data; labels arrive weeks later, so measure with delayed metrics.
- **Velocity features** count events per card, device or account over a time window. For example, compare attempts in the last five minutes with a baseline for the previous hour. Optional design prompt: [Ads clickstream analytics](../../06-case-design/02-specific-application-system/13-ads-clickstream-analytics/README.md).

## 7. Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| Blocking by `User-Agent` | Trivially bypassed, blocks real users with odd browsers | Multi-signal scoring |
| CAPTCHA everywhere | Conversion loss, accessibility problems; solving farms bypass it anyway | Invisible first, interactive only on risk |
| Rules tuned on last week's attack | Attackers adapt in hours | Monitor block rates per rule, fast rule deployment, ML retraining |
| Risk service outage | All signups blocked or all allowed | Per-flow fail mode; degrade to stricter static rules |
| No measurement of false positives | Silent customer loss | Sample challenged/blocked sessions, appeal data, conversion metrics |
