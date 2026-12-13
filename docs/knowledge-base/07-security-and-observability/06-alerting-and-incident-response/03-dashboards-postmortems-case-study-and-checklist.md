# Dashboards, Postmortems, Case Study and Checklist

## 1. Dashboards for on-call diagnosis

Dashboards should answer a sequence of questions, not display every metric. A useful hierarchy:

```mermaid
flowchart TB
  L1[Level 1: Service overview<br/>journey SLIs + budget, by region<br/>recent changes annotated] --> L2[Level 2: Service RED<br/>per route, version, region, tenant tier]
  L2 --> L3[Level 3: Dependencies<br/>calls out: latency/errors per dependency<br/>USE for pools, queues, DB, cache]
  L3 --> L4[Level 4: Explore<br/>traces, logs, profiles by trace_id / attribute]
```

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

Template:

```text
Title, severity, dates, authors, status
Summary: what happened, impact in user terms (who, how many, how long, budget consumed)
Timeline (UTC): detection, key decisions, mitigation, recovery
Detection: how was it detected? How long from start to page? Could a user-symptom alert have caught it earlier?
Root cause and contributing factors (multiple — avoid single "root cause" tunnel vision)
What went well / what went poorly / where we got lucky
Action items: each with owner, priority, due date, ticket link, category (prevent / detect / mitigate / process)
```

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
4. 14:33 fast-burn alert pages (freshness SLO, 1 h and 5 min windows, burn rate 14.4 = 14.4% bad): at ~30% bad from ~14:04, the 5 min window crosses at once but the 1 h average needs ~29 minutes to pass 14.4%. CPU and pod health dashboards were all green.
5. 14:36 IC declared SEV2; dashboard level 1 shows the drop with a config-change annotation at 14:02.
6. 14:39 config rolled back; retries subside; lag drains by 15:05; SLI recovered by 15:07 — the incident is closed only after lag is zero and a duplicate-delivery check is clean.

### Postmortem actions

| Action | Category |
|---|---|
| Config changes go through the same canary + automated analysis as code | Prevent |
| Retry budget (≤10% of requests) and jittered backoff in provider clients | Mitigate |
| Alert on "oldest unsent message age" per channel in addition to SLO burn | Detect |
| Provider timeout derived from measured provider p99.9 with headroom, documented | Prevent |
| Runbook step "check recent config changes" first | Process |

Lessons: the symptom alert (freshness SLO) caught a failure that no cause alert predicted, but the 1 h long window delayed the page by ~30 min for a 30% error ratio — hence the extra oldest-message-age alert; change annotations shortened diagnosis; rollback was the mitigation, not a fix to the provider.

## 5. Common mistakes

| Presentation | Missing question | Should be added |
|---|---|---|
| "We alert on CPU and memory" | Do users suffer? | Symptom/SLO alerts; causes on dashboards |
| "On-call will figure it out" | With what runbook and access? | Linked runbooks, tested access |
| "Fix forward" | How long does that take at 3 a.m.? | Rollback and flags first |
| "Incident resolved when the fix is deployed" | Is the SLI back, are backlogs drained, is data consistent? | Recovery verification |
| "Postmortem found human error" | Why did the system allow it? | Blameless contributing-factor analysis |
| "Action items created" | Are they closed? | Tracking and review |

## 6. Design checklist

Alerting

- [ ] Pages only for urgent, real, actionable, user-impacting conditions; SLO burn-rate alerts as the backbone.
- [ ] Cause conditions on dashboards or tickets; durability/security exceptions justified.
- [ ] Alerts scoped per region/cell; grouping, inhibition and dependency awareness configured.
- [ ] Every alert links dashboard and runbook, names owner; alerts as code.
- [ ] Alert quality reviewed weekly; pages-per-shift and actionable ratio tracked.
- [ ] Monitoring of monitoring: absence-of-data alerts, external probes, dead man's switch.

Incident response

- [ ] On-call rotation, escalation policy, handoff, sustainable load.
- [ ] Severity definitions by user impact; roles (IC, comms, scribe); one channel per incident.
- [ ] Mitigation levers exist and are tested: rollback, flags, traffic shift, degradation, load shedding.
- [ ] Recovery verification through SLIs, backlogs and data reconciliation.
- [ ] Status page and customer communication cadence.

Learning

- [ ] Dashboards hierarchical, annotated with changes, linked to traces and logs.
- [ ] Blameless postmortem template and triggers.
- [ ] Action items tracked to completion; cross-incident patterns reviewed; game days validate fixes.

## 7. Review questions

- Name the last three pages your team received. Were they actionable?
- What is the fastest mitigation for your service, and when was it last exercised?
- If the person who knows the payment integration is on holiday, how does on-call handle a PSP incident?
- Which postmortem action items from last quarter are still open, and why?

[Previous section: On-call, Incident Response and Runbooks](02-on-call-incident-response-and-runbooks.md) · [Return to the entrance of this chapter](README.md)
