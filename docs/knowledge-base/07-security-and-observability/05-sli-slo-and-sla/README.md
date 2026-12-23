# SLI, SLO and SLA

Reliability targets turn "the system should be reliable" into numbers that drive engineering decisions. An **SLI** (Service Level Indicator) measures user-experienced behaviour; an **SLO** (Objective) is the target for that SLI over a window; an **SLA** (Agreement) is a contractual promise with consequences, often less stringent than the SLO. The gap between 100% and the SLO is the **error budget**, which converts reliability into a resource you can spend on change.

Answers in this chapter:

- How to choose SLIs for availability, latency, correctness and freshness, measured from the user's perspective;
- How to set SLO targets and windows, and why 100% leaves no error budget;
- How error budgets and error budget policy govern releases;
- How multi-window, multi-burn-rate alerts detect rapid budget consumption while limiting noise.

## Topics

1. [Choosing SLIs: Availability, Latency, Correctness and Freshness](01-choosing-slis-availability-latency-correctness-and-freshness.md)
2. [SLO Targets, Error Budgets and Release Decisions](02-slo-targets-error-budgets-and-release-decisions.md)
3. [Burn-Rate Alerts, Case Study and Checklist](03-burn-rate-alerts-case-study-and-checklist.md)

Background on availability arithmetic (nines, dependency composition) is in [Availability, reliability and scalability](../../02-core-concepts/01-availability-reliability-and-scalability/README.md).

## Quick design questions

1. Who are the **users** of this service (humans, other services, data consumers), and what do they need: success, speed, correct results, fresh data?
2. For each critical journey, what is the **good event** and the **valid event**? SLI = good / valid.
3. **Where** is it measured — as close to the user as possible (load balancer, client) rather than inside one component?
4. What target makes users **unhappy if missed**, and what does one more nine cost?
5. What happens **when the budget is spent**: who decides, and what changes?

## Core trade-offs

| Choice | Benefit | Cost |
|---|---|---|
| Tighter SLO | Fewer unhappy users | Higher costs: redundancy, slower releases, more on-call load |
| Longer window (28–30 days) | Stable, matches user memory and reporting | Slow to reflect recent improvement |
| Shorter window (7 days) | Responsive | Noisy; budget resets hide chronic problems |
| Request-based SLI | Precise, weights by traffic | Low-traffic periods dominated by few requests |
| Time-based SLI (good minutes) | Simple for uptime reporting | Hides partial outages affecting a share of users |

## Key principle

Reliability is a feature with a cost curve. The right SLO is **the lowest reliability at which users are still happy**, and the error budget is the explicit permission to spend the rest on velocity.

Related: [Alerting and incident response](../06-alerting-and-incident-response/README.md), [Recovery drill, observability and case studies](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md).
