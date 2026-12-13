# Burn-Rate Alerts, Case Study and Checklist

## 1. What problem this solves

Alerting directly on "error rate > 0.1%" for a 99.9% SLO pages on every short blip, while alerting on "monthly budget exhausted" fires far too late. **Burn rate** measures how fast the budget is being consumed relative to plan, and combining windows gives alerts that are both fast for severe problems and quiet for noise.

## 2. Burn rate

```text
burn rate = observed error rate / (1 - SLO)
```

For a 99.9% SLO (budget 0.1%): an error rate of 0.1% is burn rate 1 (budget lasts exactly the window); 1.44% error rate is burn rate 14.4 (a 30-day budget gone in about 2 days).

Time to exhaust the budget = window / burn rate.

## 3. Multi-window, multi-burn-rate alerts

The approach from the Google SRE Workbook ("Alerting on SLOs"):

| Severity | Burn rate | Long window | Short window | Budget consumed when it fires |
|---|---|---|---|---|
| Page | 14.4 | 1 h | 5 min | 2% |
| Page | 6 | 6 h | 30 min | 5% |
| Ticket | 1 | 3 days | 6 h | 10% |

An alert fires only if **both** windows exceed the burn rate:

```text
alert: CheckoutBudgetBurnFast
  error_ratio[1h] > 14.4 * 0.001
  and error_ratio[5m] > 14.4 * 0.001
```

- The **long window** ensures enough budget is actually being burned (precision, fewer false alarms).
- The **short window** (≈1/12 of the long one) makes the alert reset quickly after recovery and confirms the problem is still happening.

```mermaid
flowchart LR
  E[Error ratio time series] --> L1{1h > 14.4x?}
  E --> S1{5m > 14.4x?}
  L1 & S1 --> P1[Page: fast burn]
  E --> L2{6h > 6x?}
  E --> S2{30m > 6x?}
  L2 & S2 --> P2[Page: medium burn]
  E --> L3{3d > 1x?}
  E --> S3{6h > 1x?}
  L3 & S3 --> T[Ticket: slow burn]
```

### Low-traffic services

With few requests, one failure is a large ratio. Options: generate synthetic traffic, aggregate similar services into one SLO, use longer windows, or require a minimum event count before alerting.

### Latency SLOs

Same mechanics, with "bad events" = requests slower than threshold. Use the SLO's ratio form, not raw percentile thresholds.

## 4. Case: SLOs for a ride-hailing dispatch platform

Context: rider requests a trip; dispatch matches a driver; location updates flow continuously. See [Ride dispatch](../../06-case-design/02-specific-application-system/10-ride-dispatch/README.md).

| Journey | SLI | SLO (28 days) | Measured at |
|---|---|---|---|
| Request a ride | Ride request API succeeds (non-5xx, non-timeout) | 99.95% | Edge |
| Request a ride latency | Request acknowledged < 800 ms | 99% | Edge |
| Match | Request gets a match decision (matched or "no drivers") within 30 s | 99.5% | Dispatch event stream |
| Driver location freshness | Rider map shows driver location < 5 s old | 99% of samples | Client telemetry |
| Fare correctness | Final fare equals recomputed fare from trip events | 99.99% | Daily reconciliation |
| Payment | Charge succeeds excluding card declines | 99.9% | Payment service ledger |

Decisions:

- Component SLOs: geo index service 99.99% within the request path; the location stream freshness has its own SLO with a heartbeat-based SLI.
- Alerts: multi-burn-rate per city cell (a single city outage should page even if global numbers look fine).
- Error budget policy: dispatch algorithm changes ship only via city-level canary; budget below 25% for a city freezes algorithm experiments there.
- SLA to enterprise customers (business travel accounts): 99.9% monthly ride request availability, with credits.
- "Match" is a **business-quality** SLI: "no drivers available" is a valid outcome, but a timeout is not; a sudden rise in "no drivers" is a separate symptom alert because it may mean the location pipeline is stale, not that the city is empty.

## 5. Common mistakes

| Presentation | Missing question | Should be added |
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

- Your SLO is 99.9% and a deploy causes 5% errors for 20 minutes. How much budget is gone, and when did the alert fire?
- Which of your SLIs would stay green if the service returned wrong but fast answers?
- One region of six is fully down. Does your global SLO alert? Should it?
- Product wants to move from 99.9% to 99.99%. What would you need to change?

[Previous section: SLO Targets, Error Budgets and Release Decisions](02-slo-targets-error-budgets-and-release-decisions.md) · [Return to the entrance of this chapter](README.md)
