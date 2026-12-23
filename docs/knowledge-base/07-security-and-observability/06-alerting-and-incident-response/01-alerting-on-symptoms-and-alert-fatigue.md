# Alerting on Symptoms and Alert Fatigue

## 1. What problem this solves

Most organizations have too many alerts, not too few. When dozens of pages per shift are noise, on-call engineers learn to ignore or auto-acknowledge them, and the one real alert is missed. Every page has a cost: interrupted sleep, context switching, burnout and attrition. Alerting design is about **precision** (pages that matter), **recall** (real problems are caught), **detection time** and **reset time**.

## 2. What makes an alert actionable

A page must satisfy all of:

- **Urgent**: user impact now or imminently; waiting until business hours would make it worse.
- **Real**: reflects actual impact, not a test environment or a single flapping instance.
- **Actionable**: a human can do something (a runbook step exists); if a script could do it, automate it instead.
- **Novel**: not a duplicate of another alert already firing for the same incident.

Everything else is a **ticket** (needs attention this week), a **dashboard** signal, or nothing.

## 3. Symptoms vs causes

| Response | When to use it | Examples |
|---|---|---|
| **Page** | Urgent, actionable user impact or imminent irreversible loss | Checkout SLO fast burn, confirmed 60% drop in orders versus last week, critical search freshness breach |
| **Ticket** | A trend needs action but can wait for working hours | Disk full in five days, certificate expiry in 14 days, 10% of a monthly budget spent in three days |
| **Dashboard** | A possible cause without evidence of urgent impact | CPU, memory, garbage collection, one pod restart, per-instance latency or replica lag |

CPU at 90% can coexist with healthy latency. Conversely, a broken checkout can leave CPU unchanged. Page on the user symptom and use dashboards and traces to find the cause. Escalate a forecast to a page if the time to intervene is short.

Exceptions where cause-based pages are justified: conditions with no user-visible symptom until it is too late (data durability: backup failures, replication broken; security: audit log pipeline stopped; capacity that runs out abruptly).

## 4. Alert design details

- **Burn-rate alerts** for SLOs, multi-window (see [Burn-Rate Alerts](../05-sli-slo-and-sla/03-burn-rate-alerts-case-study-and-checklist.md#3-multi-window-multi-burn-rate-alerts)).
- **Scope**: per region/cell/tenant tier, so a total outage of a small segment is not hidden by the global average.
- **Duration** (`for: 5m`) avoids flapping; combined with burn-rate windows it is mostly built in.
- **Grouping and inhibition**: when the region-down alert fires, inhibit per-service alerts in that region; group alerts by incident so one problem is one page.
- **Dependency awareness**: if the shared database is down, page the database team once, not 30 consumer teams; consumers get informational notifications.
- **Every alert has**: a summary of user impact, a link to the dashboard, a link to the runbook, the owning team, and the query that fired.
- **Alerts are code**: versioned, reviewed, tested against historical data before enabling.
- **Heartbeat / dead man's switch** to detect that alerting itself is broken.

## 5. Measuring and reducing alert fatigue

Track monthly per team:

| Metric | Example team target |
|---|---|
| Pages per on-call shift | At most two per 12-hour shift |
| Pages outside business hours | Trending down |
| Actionable ratio (page led to human action) | > 80% |
| Pages with no runbook | 0 |
| Duplicate pages per incident | 0 |
| Time to acknowledge | Minutes |

Every page gets a quick review in the weekly on-call handoff: was it actionable? If not, **delete, demote to ticket, tune, or automate**. Deleting alerts must be culturally acceptable — an unused alert is not a safety net, it is noise.

## 6. Automated remediation

Restart a stuck consumer, fail over a replica, scale up a pool — automation reduces toil and pages. Guardrails:

- Rate limit actions (at most N restarts per hour), with escalation to a human when the limit is hit.
- Do not let automation fight humans: an incident mode can pause automation.
- Log every automated action as a change event visible on dashboards.
- Automation must not amplify: mass restarts during a dependency outage cause thundering herds ([Bulkhead, circuit breaker and graceful degradation](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md)).

## 7. Failure modes

- Alerts routed to a channel nobody watches, or to a person who left.
- Alerts that depend on the failing system (alerting hosted in the same cluster, or relying on logs that stop flowing) → absence-of-data alerts, external probes.
- "Missing data" treated as healthy: a metric that stops reporting should alert, not silently stay green.
- Thresholds tuned once and never revisited after traffic doubled.
