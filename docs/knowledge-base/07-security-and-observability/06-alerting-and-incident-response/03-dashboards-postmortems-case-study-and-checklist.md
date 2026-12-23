# Dashboards, Postmortems, Case Study and Checklist

## 1. Dashboards for on-call diagnosis

Dashboards should answer a sequence of questions, not display every metric. A useful hierarchy:

1. **Overview:** compare journey SLIs and remaining budget by region against recent changes.
2. **Service:** break down rate, errors and duration by route, version and tenant tier.
3. **Dependencies:** inspect outgoing calls, pools, queues, databases and caches for saturation.
4. **Investigation:** follow a trace to related logs and profiles.

Design rules:

- **Top-left answers "are users OK?"**: SLI vs SLO, budget remaining, per region.
- **Change annotations** (deploys, flags, config, scaling, failovers) on every time-series panel.
- **Compare**: current vs last week; canary vs baseline; this region vs others.
- **Split by the dimensions that localize failures**: region/cell, version, route, dependency, tenant tier, client platform.
- **Link out**: panel → exemplar trace → logs filtered by trace ID.
- **Dashboards as code** (versioned, reviewed), owned by the team, pruned regularly. A dashboard nobody opened in 90 days can be archived.

The four-question diagnosis loop the dashboards support:

1. **What** is broken (which SLI, how bad)?
2. **Where** (region, cell, route, version, tenant, client)?
3. **When** did it start, and what **changed** then?
4. **Which dependency** or resource is on the critical path?

## 2. Blameless postmortems

A postmortem is written for every SEV1/SEV2, every incident consuming a large share of error budget, and every near miss worth learning from.

**Blameless** means the analysis assumes people acted reasonably given what they knew; the question is how the **system** (tools, processes, signals, defaults) allowed the failure, not who to punish. Blame leads to hidden information and repeat incidents.

Use these prompts:

- **Header:** title, severity, dates, authors and review status.
- **Impact:** who was affected, for how long and how much budget was consumed?
- **Timeline (UTC):** record detection, decisions, mitigation and verified recovery.
- **Detection:** how long did it take to page? Which symptom could have warned earlier?
- **Contributing factors:** what conditions combined to produce the failure?
- **Response:** what worked, what failed and where did luck help?
- **Actions:** assign an owner, priority, due date, tracking link and category to each prevention, detection, mitigation or process change.

Techniques: "5 whys" carefully (it tends to find one linear chain), contributing-factor analysis, and looking at the gap between **work as imagined and work as done**.

## 3. Improvement tracking

Postmortems without completed action items are theatre.

- Action items in the normal backlog with priority; high-priority ones linked to error budget policy.
- Track **completion rate and age** of postmortem action items per team; review monthly.
- Look for **patterns across incidents**: the same dependency, the same unsafe change type, the same missing alert. Fix classes of problems (e.g. mandatory canary for config changes) instead of single instances.
- Share postmortems widely; reading other teams' incidents is cheap learning.
- Validate fixes with **game days / chaos experiments** that replay the failure ([Recovery drill, observability and case studies](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md)).

## 4. Case: a notification platform incident

System: [Notification system](../../06-case-design/01-common-basic-system/07-notification-system/README.md) — API accepts sends, Kafka queues, per-channel workers deliver to push/email/SMS providers.

### What happened

1. 14:02 a config change lowers the push worker's provider timeout from 10 s to 1 s.
2. Provider p99 is 1.5 s; ~5% of sends time out and are retried, retries amplify load, provider starts throttling.
3. Consumer lag grows; the delivery freshness SLI ("delivered within 60 s": SLO 99%) drops to 70%.
4. At 14:33 the [fast-burn alert](../05-sli-slo-and-sla/03-burn-rate-alerts-case-study-and-checklist.md#3-multi-window-multi-burn-rate-alerts) pages. CPU and pod health still look normal.
5. At 14:36 the incident commander declares SEV2. The overview dashboard shows the drop alongside the configuration change.
6. At 14:39 responders roll back the change. Retries subside, the backlog drains by 15:05 and the current delivery rate recovers by 15:07. Responders check for duplicate deliveries before closing the incident.

### Why the page took almost half an hour

The 99% freshness objective permits 1% bad events. A 14.4x burn means 14.4% bad events. Assume constant traffic, no earlier misses and a step to 30% bad events at 14:04. Healthy traffic remains in each rolling window until enough time passes. The threshold is reached after $14.4 / 30 = 0.48$ of each window:

- **Five minutes:** $5 \times 0.48 = 2.4$ minutes, about 14:06:24.
- **One hour:** $60 \times 0.48 = 28.8$ minutes, about 14:32:48.

Both ratios must exceed the threshold. With minute-by-minute evaluation and no extra hold, the first qualifying check is 14:33. A separate oldest-message-age alert can warn sooner.

### Postmortem actions

| Action | Category |
|---|---|
| Config changes go through the same canary + automated analysis as code | Prevent |
| Retry budget (≤10% of requests) and jittered backoff in provider clients | Mitigate |
| Alert on "oldest unsent message age" per channel in addition to SLO burn | Detect |
| Provider timeout derived from measured provider p99.9 with headroom, documented | Prevent |
| Runbook step "check recent config changes" first | Process |

Lessons: the freshness SLO alert caught a failure that CPU and pod health checks missed. The one-hour window delayed the page until about 29 minutes after freshness dropped, so the team added an alert on the age of the oldest unsent message in each channel. Change annotations shortened diagnosis. Rolling back the timeout change mitigated the incident without changing the provider.

## 5. Common mistakes

| Claim | Missing question | What to add |
|---|---|---|
| "We alert on CPU and memory" | Do users suffer? | Symptom/SLO alerts; causes on dashboards |
| "On-call will figure it out" | With what runbook and access? | Linked runbooks, tested access |
| "Fix forward" | How long does that take at 3 a.m.? | Rollback and flags first |
| "Incident resolved when the fix is deployed" | Is the SLI back, are backlogs drained, is data consistent? | Recovery verification |
| "Postmortem found human error" | Why did the system allow it? | Blameless contributing-factor analysis |
| "Action items created" | Are they closed? | Tracking and review |

## 6. Design checklist

### Alerting

- [ ] Pages only for urgent, real, actionable, user-impacting conditions; SLO burn-rate alerts as the backbone.
- [ ] Cause conditions on dashboards or tickets; durability/security exceptions justified.
- [ ] Alerts scoped per region/cell; grouping, inhibition and dependency awareness configured.
- [ ] Every alert links dashboard and runbook, names owner; alerts as code.
- [ ] Alert quality reviewed weekly; pages-per-shift and actionable ratio tracked.
- [ ] Monitoring of monitoring: absence-of-data alerts, external probes, dead man's switch.

### Incident response

- [ ] On-call rotation, escalation policy, handoff, sustainable load.
- [ ] Severity definitions by user impact; roles (IC, comms, scribe); one channel per incident.
- [ ] Mitigation levers exist and are tested: rollback, flags, traffic shift, degradation, load shedding.
- [ ] Recovery verification through SLIs, backlogs and data reconciliation.
- [ ] Status page and customer communication cadence.

### Learning

- [ ] Dashboards hierarchical, annotated with changes, linked to traces and logs.
- [ ] Blameless postmortem template and triggers.
- [ ] Action items tracked to completion; cross-incident patterns reviewed; game days validate fixes.

## 7. Review questions

- Name the last three pages your team received. Were they actionable?
- What is the fastest mitigation for your service, and when was it last exercised?
- If the person who knows the payment integration is on holiday, how does on-call handle a PSP incident?
- Which postmortem action items from last quarter are still open, and why?
