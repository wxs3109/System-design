# SLO Targets, Error Budgets and Release Decisions

## 1. What problem this solves

Without explicit targets, reliability is negotiated during every incident and every release: product wants speed, operations wants stability, and nobody has data. An SLO plus an error budget makes the trade-off explicit and pre-agreed.

## 2. Setting targets

```text
SLO: 99.9% of checkout requests succeed, measured at the edge, over a rolling 28-day window
```

Each SLO states: SLI, target, window, measurement point, and exclusions.

How to choose the number:

1. Start from **current performance** over the last months — an SLO far above reality just pages forever; far below hides regressions.
2. Check **user expectation**: which outage durations produce complaints, churn, revenue loss?
3. Check **dependency limits**: you cannot exceed the reliability of a hard dependency without redundancy (see [Choosing SLIs](01-choosing-slis-availability-latency-correctness-and-freshness.md) on composition).
4. Choose a target that is **achievable and worth defending**; revisit quarterly.

Budget arithmetic for a 30-day window:

| SLO | Error budget | Allowed full-outage time per 30 days |
|---|---|---|
| 99% | 1% | 7 h 12 min |
| 99.5% | 0.5% | 3 h 36 min |
| 99.9% | 0.1% | 43 min |
| 99.95% | 0.05% | 21.6 min |
| 99.99% | 0.01% | 4.3 min |

At 99.99%, one bad deploy with 10-minute detection plus rollback consumes more than two months of budget; it requires automated canary analysis and automated rollback, not just "be careful". Each additional nine changes the architecture and process, not just the number.

**100% is the wrong target**: users cannot perceive the difference beyond their own network's reliability, and a 100% target forbids all change.

## 3. SLO vs SLA

| | SLO | SLA |
|---|---|---|
| Audience | Engineering and product | Customers, legal |
| Consequence | Internal policy (freeze, prioritization) | Service credits, penalties |
| Level | Tighter, e.g. 99.95% | Looser, e.g. 99.9% |
| Measurement | Detailed SLIs | Contractually defined, often simpler |

Keep a gap so you notice and react to SLO breaches before they become SLA breaches. Define SLA measurement precisely (what counts as downtime, per region or global, how customers claim credits).

## 4. Error budget policy

The budget is only useful if spending it has agreed consequences. A written policy, signed off by engineering and product leadership:

```mermaid
flowchart LR
  A[Budget remaining > 50%] -->|normal| N[Release freely<br/>run experiments, chaos tests]
  B[Budget 0-50%] -->|caution| C[Extra review for risky changes<br/>prioritize top reliability items]
  D[Budget exhausted] -->|freeze| F[Only fixes and security patches<br/>reliability work first<br/>until budget recovers]
```

Policy details to agree in advance:

- Who can grant exceptions (e.g. security fix, legal deadline).
- Whether incidents caused by dependencies or by a single huge event count (usually yes for the SLO; the postmortem decides follow-ups).
- A postmortem is required when a single incident consumes more than a threshold (e.g. 20%) of the budget.
- Budget is also a **license to take risk**: if budget is consistently unused, release faster or lower infrastructure cost.

## 5. Using budgets in release engineering

- **Progressive delivery**: canary to 1% → 10% → 50% → 100%, comparing canary SLIs to the baseline (automated canary analysis). A canary that burns budget faster than baseline is rolled back automatically.
- **Feature flags** decouple deploy from release; turning off a flag is the fastest mitigation.
- **Risky operations** (schema migrations, region failovers, key rotations) are scheduled when budget is healthy.
- **Budget per cell/region**: a cell-based architecture can freeze one cell's rollouts — see [Cell and multi-region topology](../../05-general-design-patterns/09-cell-and-multi-region-topology/README.md).

## 6. Failure modes

| Failure | Symptom | Fix |
|---|---|---|
| SLO set aspirationally | Constantly violated, ignored | Base on reality, improve deliberately |
| No policy attached | Budget exhausted, releases continue | Written, signed error budget policy |
| Too many SLOs | Nobody tracks them | 3–5 per service, journey-focused |
| SLO only reviewed monthly | Budget gone before anyone notices | Burn-rate alerts (next section) |
| SLA = SLO | Every SLO miss costs money, encourages hiding incidents | Keep margin |

[Previous section: Choosing SLIs: Availability, Latency, Correctness and Freshness](01-choosing-slis-availability-latency-correctness-and-freshness.md) · [Return to the entrance of this chapter](README.md) · [Next section: Burn-Rate Alerts, Case Study and Checklist](03-burn-rate-alerts-case-study-and-checklist.md)
