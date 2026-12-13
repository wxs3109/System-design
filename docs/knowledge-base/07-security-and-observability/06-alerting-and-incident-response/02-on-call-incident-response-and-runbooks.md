# On-call, Incident Response and Runbooks

## 1. What problem this solves

Incidents are chaotic: many people join, everyone debugs in parallel, nobody updates customers, two engineers roll back different things at once. A lightweight, practised **incident management** structure (inspired by the Incident Command System, as described in the Google SRE book and PagerDuty's public incident response guide) keeps response coordinated.

## 2. On-call structure

- **Primary and secondary** on-call per service or service group; follow-the-sun rotations across time zones where possible to avoid night pages.
- **Escalation policy**: unacknowledged page escalates to secondary after N minutes, then to the manager / incident commander pool.
- **Handoff** at rotation change: open incidents, ongoing risks, noisy alerts to fix.
- **Sustainable load**: on-call compensated, measured (pages, hours), with the expectation that on-call engineers spend non-incident time on reliability and toil reduction.
- **Access readiness**: on-call engineers have tested access to dashboards, logs, deploy/rollback tooling and break-glass production access (with audit, see [Authorization Models, Tenant Isolation and Audit](../01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md)).

## 3. Severity levels

| Severity | Definition (example) | Response |
|---|---|---|
| SEV1 | Critical journey down or data loss/security breach for many users | Page immediately, incident commander, exec + customer comms, status page |
| SEV2 | Major degradation, significant subset of users or a region | Page, incident commander, status page if customer-visible |
| SEV3 | Minor impact, workaround exists | Business hours, ticket |
| SEV4 | No user impact, potential risk | Ticket |

Declare early and downgrade later; an under-declared incident lacks coordination. Severity is based on **user impact**, not on how interesting the cause is.

## 4. Roles

```mermaid
flowchart TB
  IC[Incident Commander<br/>coordinates, decides, delegates] --> OPS[Operations lead / responders<br/>investigate and mitigate]
  IC --> COMMS[Communications lead<br/>status page, customers, execs]
  IC --> SCRIBE[Scribe<br/>timeline, decisions, actions]
  IC --> SME[Subject matter experts<br/>pulled in as needed]
```

- The **incident commander** does not debug; they keep the overview, assign tasks, make decisions (e.g. "we roll back now"), and run regular checkpoints.
- **One channel** per incident (chat room + bridge), named and linked from the alert.
- **Status cadence**: internal update every 15–30 min, external status page update with impact and next update time — even if "still investigating".
- Changes during the incident are **announced** in the channel before execution, to avoid conflicting actions.

## 5. Mitigate first

Mitigation options, roughly fastest to slowest:

| Mitigation | When |
|---|---|
| Roll back the last deploy / config / flag | Impact started after a change (the most common cause) |
| Disable feature flag / kill switch | New feature path misbehaving |
| Shift traffic away (drain region/cell, failover) | Localized failure |
| Shed load / enable degraded mode | Overload, dependency down ([Bulkhead, circuit breaker and graceful degradation](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md)) |
| Scale up | Capacity exhaustion with healthy dependencies |
| Block abusive traffic | Attack ([Edge Defence](../03-abuse-prevention-and-rate-limiting/03-edge-defence-waf-ddos-and-origin-protection.md)) |
| Restore from backup / replay | Data corruption ([Replication, failover and disaster recovery](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md)) |
| Hotfix | Only when nothing above is possible |

Design implication: **these levers must exist before the incident**. Rollback must be fast and safe (backward-compatible schema changes, see [Evolution and data migration](../../05-general-design-patterns/10-evolution-and-data-migration/README.md)); flags and traffic shifting must be tested; degraded modes must be implemented.

Before destructive mitigation (restart, failover), capture cheap evidence: a heap dump, a trace sample, the current config — but do not delay mitigation of a SEV1 for it.

## 6. Recovery verification

An incident is not over when the fix is deployed; it is over when the **SLI** is back to normal:

- Watch the same symptom metric that paged; confirm across regions/tenants.
- Check backlogs: queues draining, retries not causing a second spike, caches warming.
- Check data: reconciliation for writes during the incident, DLQ replay, duplicate side effects ([DLQ, replay, reconciliation and verification](../../02-core-concepts/06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md)).
- Undo temporary mitigations deliberately (re-enable features, restore traffic) with monitoring.

## 7. Runbooks

A runbook turns an alert into steps. Structure:

```text
Alert: CheckoutBudgetBurnFast
Impact: users cannot complete checkout in <region>
Dashboards: <links: journey dashboard, dependency dashboard>
First checks (5 min):
  1. Recent changes? (deploy annotations, flag changes) -> roll back
  2. Which step fails? (checkout.step breakdown on dashboard)
  3. Payment provider status? -> switch to secondary provider flag
  4. Region-specific? -> drain region via traffic manager
Escalation: payments on-call if PSP errors; DB on-call if pool saturation
Verification: SLI back above 99.9% for 15 min; payment reconciliation job clean
Last reviewed: 2026-11-20 by <team>
```

Rules: link from the alert; executable steps (commands, buttons) rather than prose; reviewed after every use; automated where steps are mechanical. A runbook that is never tested rots — run them in game days.

## 8. Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| No incident commander | Parallel uncoordinated changes | Declare incident, assign IC early |
| Debugging before mitigating | Prolonged impact | Rollback-first culture |
| Rollback unsafe (one-way migration) | No fast mitigation | Expand/contract migrations |
| Silent status page | Customer trust loss, support flood | Comms role, update cadence |
| Hero culture | One person knows everything, burnout | Runbooks, rotations, shadowing |

[Previous section: Alerting on Symptoms and Alert Fatigue](01-alerting-on-symptoms-and-alert-fatigue.md) · [Return to the entrance of this chapter](README.md) · [Next section: Dashboards, Postmortems, Case Study and Checklist](03-dashboards-postmortems-case-study-and-checklist.md)
