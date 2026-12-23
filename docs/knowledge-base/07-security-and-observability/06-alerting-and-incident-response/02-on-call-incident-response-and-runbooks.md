# On-call, Incident Response and Runbooks

## 1. What problem this solves

Incidents are chaotic: many people join, everyone debugs in parallel, nobody updates customers, two engineers roll back different things at once. A lightweight, practised **incident management** structure (inspired by the Incident Command System, as described in the Google SRE book and PagerDuty's public incident response guide) keeps response coordinated.

## 2. On-call structure

- **Primary and secondary** on-call per service or service group; follow-the-sun rotations across time zones where possible to avoid night pages.
- **Escalation policy**: unacknowledged page escalates to secondary after N minutes, then to the manager / incident commander pool.
- **Handoff** at rotation change: open incidents, ongoing risks, noisy alerts to fix.
- **Sustainable load**: on-call compensated, measured (pages, hours), with the expectation that on-call engineers spend non-incident time on reliability and toil reduction.
- **Access readiness**: on-call engineers have tested access to dashboards, logs, deploy/rollback tooling and break-glass production access (with audit, see [Audit logs](../01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md#6-audit-logs)).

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
  IC[Incident commander] --> OPS[Operations lead]
  IC --> COMMS[Communications lead]
  IC --> SCRIBE[Scribe]
  IC --> SME[Subject matter experts]
```

- The **incident commander** does not debug; they keep the overview, assign tasks, make decisions (e.g. "we roll back now"), and run regular checkpoints.
- The **operations lead** directs mitigation with subject matter experts. The **scribe** records the timeline and decisions. The **communications lead** updates customers and stakeholders.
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

Design implication: **these levers must exist before the incident**. Rollback must be fast and safe (backward-compatible schema changes, see [Evolution and data migration](../../05-general-design-patterns/10-evolution-and-data-migration/README.md#transferring-write-authority-and-rolling-back)); flags and traffic shifting must be tested; degraded modes must be implemented.

Before destructive mitigation (restart, failover), capture cheap evidence: a sanitized trace sample and recent configuration changes — but do not delay mitigation of a SEV1 for it.

## 6. Recovery verification

An incident is not over when the fix is deployed; it is over when the **SLI** is back to normal:

- Watch the same symptom metric that paged; confirm across regions/tenants.
- Check backlogs: queues draining, retries not causing a second spike, caches warming.
- Check data: reconciliation for writes during the incident, DLQ replay, duplicate side effects ([DLQ, replay, reconciliation and verification](../../02-core-concepts/06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md)).
- Undo temporary mitigations deliberately (re-enable features, restore traffic) with monitoring.

## 7. Runbooks

A runbook turns an alert into tested actions. For example, `CheckoutBudgetBurnFast` means customers may be unable to complete checkout in the affected region.

### First five minutes

1. Open the journey dashboard. Identify affected regions, the failing checkout step and recent changes.
2. If a release correlates with impact and rollback is safe, revert it or disable the feature flag.
3. Check payment provider errors. Before switching providers, reconcile ambiguous charges and verify duplicate protection.
4. For a regional outage, confirm spare capacity and data readiness before shifting traffic.

### Escalation and verification

- Escalate provider failures to payments on-call and connection pool saturation to database on-call.
- For this example, verify checkout success above 99.9% for 15 minutes, a draining backlog and clean payment reconciliation.
- Link the runbook and dashboards from the alert. Name the owner, record the last drill and review the instructions after each use.

## 8. Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| No incident commander | Parallel uncoordinated changes | Declare incident, assign IC early |
| Debugging before mitigating | Prolonged impact | Rollback-first culture |
| Rollback unsafe (one-way migration) | No fast mitigation | Expand/contract migrations |
| Silent status page | Customer trust loss, support flood | Comms role, update cadence |
| Hero culture | One person knows everything, burnout | Runbooks, rotations, shadowing |
