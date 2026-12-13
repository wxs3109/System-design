# Alerting and Incident Response

Detection is worthless if it pages the wrong person, at the wrong time, about the wrong thing — or if the person paged has no way to act. This chapter covers the human system around production: which alerts deserve to wake someone, how on-call and incidents are organized, how dashboards and runbooks support diagnosis, how to mitigate first and fix later, and how blameless postmortems turn incidents into improvements.

Answers in this chapter:

- What makes an alert actionable; symptom vs cause alerts; how alert fatigue happens and is prevented;
- On-call structure, severity levels, incident roles, escalation and communication;
- Dashboards and runbooks for on-call diagnosis; rollback, degradation and recovery verification;
- Blameless postmortems and tracking improvements to completion.

## Chapter Navigation

1. [Alerting on Symptoms and Alert Fatigue](01-alerting-on-symptoms-and-alert-fatigue.md)
2. [On-call, Incident Response and Runbooks](02-on-call-incident-response-and-runbooks.md)
3. [Dashboards, Postmortems, Case Study and Checklist](03-dashboards-postmortems-case-study-and-checklist.md)

## One minute judgment method

1. Would the person paged **know what to do** within five minutes? If not, the alert or the runbook is wrong.
2. Does the alert fire on **user impact** (SLO burn, journey failure) or on a guess about a cause?
3. Is there a **fast mitigation** that does not require understanding the root cause (rollback, flag off, failover, shed load)?
4. Who is **incident commander**, who talks to customers, and how is status communicated?
5. After the incident, which **action items** exist, who owns them, and are they actually closed?

## Core trade-offs

| Choice | Benefit | Cost |
|---|---|---|
| Page on symptoms only | Few, meaningful pages | Slower to see slow-building causes (use tickets for those) |
| Page on causes too | Earlier warning | Noise, alert fatigue, ignored pages |
| Mitigate before root cause | Shorter user impact | Evidence may be lost; capture it first if cheap |
| Automated remediation | Fast, no human needed | Can amplify failures; needs guards and audit |
| Centralized SRE on-call | Expertise in operations | Distance from code; "throw over the wall" |
| Service-owner on-call ("you build it, you run it") | Incentive to build operable systems | On-call burden on product teams |

## A principle

**Mitigate first, then diagnose, then fix**. The goal of incident response is to restore the user's experience as fast as possible; understanding comes after the bleeding stops — and the postmortem turns that understanding into durable change.

Related: [SLI, SLO and SLA](../05-sli-slo-and-sla/README.md), [Logs, Metrics and Tracing](../04-logs-metrics-and-tracing/README.md), [Fault tolerance, graceful degradation and disaster recovery](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/README.md).
