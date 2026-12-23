# Burn-Rate Alerts, Case Study and Checklist

## 1. What problem this solves

Alerting directly on "error rate > 0.1%" for a 99.9% SLO pages on every short blip, while alerting on "monthly budget exhausted" fires far too late. **Burn rate** measures how fast the budget is being consumed relative to plan, and combining windows gives alerts that are both fast for severe problems and quiet for noise.

## 2. Burn rate

Divide the observed bad-event fraction by the allowed bad-event fraction, $1 - \mathrm{SLO}$, using fractions rather than percentages for the formula.

For a 99.9% SLO the allowance is 0.1%. An error rate of 0.1% burns at 1x. An error rate of 1.44% burns at 14.4x. With constant traffic, a full 30-day budget and a sustained rate, the equivalent time to spend that budget is $30 / 14.4$ days, just over two days. This is not a forecast of when earlier failures will age out of a rolling window.

## 3. Multi-window, multi-burn-rate alerts

For a 30-day objective, evaluate each row independently. **Both conditions in the same row must hold.** The last column is the approximate share spent over the long window at the threshold, assuming uniform traffic.

| Action | Long-window burn | AND short-window burn | Budget share |
|---|---|---|---|
| Page: fast burn | 1-hour burn > 14.4x | 5-minute burn > 14.4x | 2% |
| Page: medium burn | 6-hour burn > 6x | 30-minute burn > 6x | 5% |
| Ticket: slow burn | 3-day burn > 1x | 6-hour burn > 1x | 10% |

For example, the fast page for a 99.9% objective requires both the one-hour and five-minute bad-event ratios to exceed 1.44%. The long window filters brief spikes. The short window confirms that the problem is still active and helps the alert clear after recovery. Group overlapping alerts for the same incident.

### Low-traffic services

With few requests, one failure is a large ratio. Options: generate synthetic traffic, aggregate similar services into one SLO, use longer windows, or require a minimum event count before alerting.

### Latency SLOs

For a success-within-deadline objective, count failed, timed-out and late requests as bad events. Use the SLO's ratio form, not raw percentile thresholds.

## 4. Case: SLOs for a ride-hailing dispatch platform

Context: rider requests a trip; dispatch matches a driver; location updates flow continuously. Optional design prompt: [Ride dispatch](../../06-case-design/02-specific-application-system/10-ride-dispatch/README.md).

| Journey | SLI | SLO (28 days) | Measured at |
|---|---|---|---|
| Request a ride | Valid ride request is accepted | 99.95% | Edge |
| Request a ride latency | Valid request succeeds within 800 ms | 99% | Edge |
| Match | Request gets a match decision (matched or "no drivers") within 30 s | 99.5% | Dispatch event stream |
| Driver location freshness | Rider map shows driver location < 5 s old | 99% of samples | Client telemetry |
| Fare correctness | Final fare equals recomputed fare from trip events | 99.99% | Daily reconciliation |
| Payment | Charge succeeds excluding card declines | 99.9% | Payment service ledger |

Decisions:

- Component SLOs: geo index service 99.99% within the request path; the location stream freshness has its own SLO with a heartbeat-based SLI.
- Alerts: multi-burn-rate per city cell (a single city outage should page even if global numbers look fine).
- Error budget policy: dispatch algorithm changes ship only via city-level canary; budget below 25% for a city freezes algorithm experiments there.
- SLA to enterprise customers (business travel accounts): 99.9% monthly ride request availability, with credits.
- The match decision SLI measures **timeliness**, not match quality: "no drivers available" is a valid outcome, but a timeout is not; a sudden rise in "no drivers" is a separate symptom alert because it may mean the location pipeline is stale, not that the city is empty.

## 5. Common mistakes

| Claim | Missing question | What to add |
|---|---|---|
| "SLO is 99.99%" | Measured where, over what window, and can you afford it? | Full SLO statement, cost analysis |
| "We alert at error rate > 1%" | Relative to which SLO, and how long? | Multi-window burn-rate alerts |
| "Service SLO = journey SLO" | Composition | Tighter component SLOs or redundancy |
| "Uptime from health checks" | Partial failures, wrong answers | Request-based and correctness SLIs |
| "SLO dashboard exists" | What happens when budget runs out? | Error budget policy |

## 6. Design checklist

- [ ] 3–5 critical journeys identified with owners.
- [ ] Each SLI is a good/valid ratio with explicit exclusions and a measurement point near the user.
- [ ] Availability, latency, and where relevant correctness, freshness and completeness covered.
- [ ] Targets from historical data and user needs; window chosen; reviewed quarterly.
- [ ] Component SLOs consistent with journey SLO composition; dependencies' published SLOs known.
- [ ] SLA (if any) looser than SLO, precisely defined.
- [ ] Error budget policy written and agreed; budget used in release gating and canaries.
- [ ] Multi-window, multi-burn-rate alerts; per region/cell; low-traffic handling.
- [ ] SLO reports reviewed regularly; large budget spends get postmortems.

## 7. Review questions

- Assume uniform traffic, no prior errors and a 99.9% SLO over 30 days. A deployment causes 5% errors for 20 minutes. How much budget is gone, and when did the alert fire?
- Which of your SLIs would stay green if the service returned wrong but fast answers?
- One region of six is fully down. Does your global SLO alert? Should it?
- Product wants to move from 99.9% to 99.99%. What would you need to change?
