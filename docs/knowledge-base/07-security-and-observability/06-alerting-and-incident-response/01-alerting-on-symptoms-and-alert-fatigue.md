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

## 4. From a sample to an alert

Follow one example: a warehouse records the temperature of its freezers every 20 seconds.

A **sample** is a timestamp and a value. It belongs to one [time series](../04-logs-metrics-and-tracing/01-signals-what-logs-metrics-and-traces-answer.md#2-metrics), such as `freezer_temp{site="north", unit="7"}`.

### Collect: pull or push

- **Pull (scrape):** the collector asks each target for its current values on a schedule. It controls the rate, and a failed scrape shows at once that a target cannot be reached. It needs an up-to-date list of targets and network access to them.
- **Push:** each source sends its samples. This fits short jobs that end before the next scrape, and devices behind a firewall. Silence is ambiguous: the source may be dead, or have nothing to say. Sources also need a small buffer and spaced-out retries, so that recovery after an outage does not flood the collector.

Pull suits long-running services in a network you control. Many systems accept both.

### Keep raw samples briefly, rollups longer

One freezer produces 1,576,800 samples a year. A yearly chart does not need them all. A background job summarizes each minute or hour into a **rollup**, and raw samples expire sooner.

Store values that can be combined again: `sum`, `count`, `min` and `max`. Suppose one sample arrives in the second minute instead of three:

| Period | sum | count | min | max | Average |
|---|---|---|---|---|---|
| Minute 1 (−20, −20, −20) | −60 | 3 | −20 | −20 | −20 |
| Minute 2 (−12) | −12 | 1 | −12 | −12 | −12 |
| Combined | −72 | 4 | −20 | −12 | **−18** |

Add the sums and counts, take the smallest `min` and the largest `max`, then divide: −72 / 4 = −18. Averaging the two averages gives −16, which is wrong. The `max` also keeps the −12 spike that an average hides.

**Percentiles cannot be combined this way.** Suppose each site reports how long freezer doors stay open:

| Site | 0–10 s | 10–30 s | 30–60 s | p90 falls in |
|---|---|---|---|---|
| North, 900 openings | 880 | 15 | 5 | 0–10 s |
| South, 100 openings | 10 | 20 | 70 | 30–60 s |
| Both, 1,000 openings | 890 | 35 | 75 | **10–30 s** |

Averaging the two upper limits, 10 and 60, gives 35 s. The real p90 is the 900th opening, between 10 and 30 s. Keep histogram counts, add them bucket by bucket, then find the percentile. The bucket limits must match.

A rollup cannot be turned back into raw samples. Wait for late samples before closing a period, or recalculate it when they arrive.

### Query: window and step

A chart asks for a time range, for example the last 6 hours. Two more values shape the result:

- The **step** is the distance between two points on the chart. With a step of 1 minute, 6 hours give 360 points.
- The **window** is how far back each point looks. "Average over 5 minutes" at 10:00 uses the samples from 09:55 to 10:00.

If the step is longer than the window, some samples are never read, and a short spike between two points can disappear.

### Evaluate: inactive, pending, firing, resolved

A rule has a condition and a duration: "temperature above −15 °C **for** 10 minutes". An evaluator checks it every minute and keeps a state:

| Time | Temperature | State |
|---|---|---|
| 02:00 | −18 | **Inactive** |
| 02:01 | −14 | **Pending**: the timer starts |
| 02:06 | −16 | Inactive: the timer is cleared |
| 02:09 | −13 | Pending: a new timer starts |
| 02:19 | −12 | **Firing**: true at every check for 10 minutes, so notify |
| 02:31 | −17 | **Resolved**: send the all-clear, then return to inactive |

The duration removes short spikes but delays the alert. Here a real failure can wait up to 20 s for a sample, 60 s for a check and then 10 minutes. For damage that cannot be undone, use a short duration or none.

Three details matter:

- Save the state and the timer start, so a restarted evaluator does not forget a pending or firing alert.
- Run evaluation separately from dashboard queries. Heavy dashboard use during an incident must not delay alerts.
- Let a separate notifier retry failed deliveries. A stable key per notification removes most duplicates; a rare repeat is better than a lost alert. The notifier can also silence an alert during planned work.

No data is not the same as "condition false". Add a separate rule for a series that has stopped reporting.

### Check that alerting itself works

If the evaluator stops, every rule goes quiet, which looks like good health. A **dead-man check** turns silence into a signal. One rule always fires and sends a message through the whole pipeline, say every minute, to a service outside your system. If that service receives nothing for five minutes, it pages someone by its own route. Hosting it on the same cluster would let one failure stop both.

### When to use less

A small team can run one collector that stores, evaluates and notifies. Add rollups when long charts become slow or raw storage too expensive. Do not depend on rollups to investigate a single short event.

## 5. Alert design details

- **Burn-rate alerts** for SLOs, multi-window (see [Burn-Rate Alerts](../05-sli-slo-and-sla/03-burn-rate-alerts-case-study-and-checklist.md#3-multi-window-multi-burn-rate-alerts)).
- **Scope**: per region/cell/tenant tier, so a total outage of a small segment is not hidden by the global average.
- **Duration** (`for: 5m`) avoids flapping; combined with burn-rate windows it is mostly built in.
- **Grouping and inhibition**: when the region-down alert fires, inhibit per-service alerts in that region; group alerts by incident so one problem is one page.
- **Dependency awareness**: if the shared database is down, page the database team once, not 30 consumer teams; consumers get informational notifications.
- **Every alert has**: a summary of user impact, a link to the dashboard, a link to the runbook, the owning team, and the query that fired.
- **Alerts are code**: versioned, reviewed, tested against historical data before enabling.
- **Heartbeat / dead man's switch** to detect that alerting itself is broken.

## 6. Measuring and reducing alert fatigue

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

## 7. Automated remediation

Restart a stuck consumer, fail over a replica, scale up a pool — automation reduces toil and pages. Guardrails:

- Rate limit actions (at most N restarts per hour), with escalation to a human when the limit is hit.
- Do not let automation fight humans: an incident mode can pause automation.
- Log every automated action as a change event visible on dashboards.
- Automation must not amplify: mass restarts during a dependency outage cause thundering herds ([Bulkhead, circuit breaker and graceful degradation](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md)).

## 8. Failure modes

- Alerts routed to a channel nobody watches, or to a person who left.
- Alerts that depend on the failing system (alerting hosted in the same cluster, or relying on logs that stop flowing) → absence-of-data alerts, external probes.
- "Missing data" treated as healthy: a metric that stops reporting should alert, not silently stay green.
- Thresholds tuned once and never revisited after traffic doubled.
