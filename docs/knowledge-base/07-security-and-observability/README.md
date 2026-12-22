# Security and Observability

The goal: systems that not only run, but are **protected, measured, diagnosed and recovered**. Security decides who may do what and keeps data and capacity safe from misuse; observability tells you whether users are being served and, when not, where and why. Both are cross-cutting: they add requirements to every component in [Infrastructure Components](../04-Infrastructure-Components/README.md) and every case in [Case Design](../06-case-design/README.md).

## A mid-level walkthrough: follow one report request

Use the [daily sales report](../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/10-end-to-end-data-pipeline.md) to practice these decisions. If you arrived from an earlier chapter, read just the relevant row and return to the case.

| Earlier design decision | What to explain before moving on |
|---|---|
| [API Gateway](../04-Infrastructure-Components/03-api-gateway/README.md) | [Authenticate](01-authentication-and-authorization/01-identities-sessions-and-tokens.md) the caller at entry. [Authorize](01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md) access to this report in this tenant at the service. Why does a valid token not grant access to every report? |
| [Data layout](../03-data-and-storage/08-multi-tenant-data-layout/README.md) | [Encrypt](02-encryption-and-key-management/01-encryption-in-transit-and-at-rest.md) the connection and stored data. Which fields must also be [removed or masked](02-encryption-and-key-management/04-data-classification-tokenization-and-masking.md) in diagnostic logs? |
| [Background task](../05-general-design-patterns/04-long-running-task-submission-and-execution/README.md) | If a refresh stalls, use [metrics and logs](04-logs-metrics-and-tracing/01-signals-what-logs-metrics-and-traces-answer.md) to find the affected queue and [Trace Context](04-logs-metrics-and-tracing/03-distributed-tracing-and-context-propagation.md) to connect the producer and worker. Was the delay in the queue or in execution? |
| [Availability target](../02-core-concepts/01-availability-reliability-and-scalability/README.md) | A report can open quickly but show yesterday's data. Define a [freshness indicator](05-sli-slo-and-sla/01-choosing-slis-availability-latency-correctness-and-freshness.md), a target and a window. Which missed refreshes warrant [paging the owner](06-alerting-and-incident-response/01-alerting-on-symptoms-and-alert-fatigue.md)? |

## Section Navigation

### 1. [Authentication and Authorization](01-authentication-and-authorization/README.md)

1. [Identities, Sessions and Tokens](01-authentication-and-authorization/01-identities-sessions-and-tokens.md) — principal types, Sessions vs JWT, revocation, API Keys
2. [OAuth 2.0, OpenID Connect and PKCE](01-authentication-and-authorization/02-oauth2-openid-connect-and-pkce.md) — flows per client, PKCE, Token Exchange, federation
3. [Service-to-Service Identity and mTLS](01-authentication-and-authorization/03-service-to-service-identity-and-mtls.md) — Zero Trust, SPIFFE, propagating end-user context
4. [Authorization Models, Tenant Isolation and Audit](01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md) — RBAC/ABAC/ReBAC, PEP/PDP, audit logs
5. [Case Study and Design Checklist](01-authentication-and-authorization/05-case-study-and-design-checklist.md)

### 2. [Encryption and Key Management](02-encryption-and-key-management/README.md)

1. [Encryption in transit and at rest](02-encryption-and-key-management/01-encryption-in-transit-and-at-rest.md) — TLS 1.3, layers of at-rest encryption, crypto agility
2. [Envelope Encryption, Key Hierarchy and Rotation](02-encryption-and-key-management/02-envelope-encryption-key-hierarchy-and-rotation.md) — DEK/KEK, KMS, rotation, crypto-shredding, BYOK
3. [Secrets, Certificates and Trust Boundaries](02-encryption-and-key-management/03-secrets-certificates-and-trust-boundaries.md) — secret elimination, zero-downtime rotation, PKI
4. [Data Classification, Tokenization and Masking](02-encryption-and-key-management/04-data-classification-tokenization-and-masking.md) — shadow copies, retention, deletion
5. [Case Study and Design Checklist](02-encryption-and-key-management/05-case-study-and-design-checklist.md)

### 3. [Abuse Prevention and Rate Limiting](03-abuse-prevention-and-rate-limiting/README.md)

1. [Rate Limiting Dimensions, Algorithms and Quotas](03-abuse-prevention-and-rate-limiting/01-rate-limiting-dimensions-algorithms-and-quotas.md)
2. [Bots, Credential Stuffing, Spam and Fraud](03-abuse-prevention-and-rate-limiting/02-bots-credential-stuffing-spam-and-fraud.md)
3. [Edge Defence: WAF, DDoS and Origin Protection](03-abuse-prevention-and-rate-limiting/03-edge-defence-waf-ddos-and-origin-protection.md)
4. [Enforcement, Appeals, Case Study and Checklist](03-abuse-prevention-and-rate-limiting/04-enforcement-appeals-case-study-and-checklist.md) — bans, takedowns and appeal paths

### 4. [Logs, Metrics and Tracing](04-logs-metrics-and-tracing/README.md)

1. [Signals: What Logs, Metrics and Traces Answer](04-logs-metrics-and-tracing/01-signals-what-logs-metrics-and-traces-answer.md) — RED, USE, business metrics, cardinality
2. [Structured Logs, Correlation and Sampling](04-logs-metrics-and-tracing/02-structured-logs-correlation-and-sampling.md) — retention, cost and privacy
3. [Distributed Tracing and Context Propagation](04-logs-metrics-and-tracing/03-distributed-tracing-and-context-propagation.md) — W3C Trace Context, OpenTelemetry, tail sampling
4. [Telemetry Pipeline, Case Study and Checklist](04-logs-metrics-and-tracing/04-telemetry-pipeline-case-study-and-checklist.md)

### 5. [SLI, SLO and SLA](05-sli-slo-and-sla/README.md)

1. [Choosing SLIs: Availability, Latency, Correctness and Freshness](05-sli-slo-and-sla/01-choosing-slis-availability-latency-correctness-and-freshness.md) — user vs component perspective
2. [SLO Targets, Error Budgets and Release Decisions](05-sli-slo-and-sla/02-slo-targets-error-budgets-and-release-decisions.md)
3. [Burn-Rate Alerts, Case Study and Checklist](05-sli-slo-and-sla/03-burn-rate-alerts-case-study-and-checklist.md) — multi-window alarms

### 6. [Alerting and Incident Response](06-alerting-and-incident-response/README.md)

1. [Alerting on Symptoms and Alert Fatigue](06-alerting-and-incident-response/01-alerting-on-symptoms-and-alert-fatigue.md)
2. [On-call, Incident Response and Runbooks](06-alerting-and-incident-response/02-on-call-incident-response-and-runbooks.md) — severity, escalation, rollback, degradation, recovery verification
3. [Dashboards, Postmortems, Case Study and Checklist](06-alerting-and-incident-response/03-dashboards-postmortems-case-study-and-checklist.md) — blameless postmortems and improvement tracking

## How the groups connect

```mermaid
flowchart LR
  A[1 AuthN / AuthZ] --> B[2 Keys and secrets]
  A --> C[3 Abuse prevention]
  A & B & C -- audit, security signals --> D[4 Logs, metrics, traces]
  D --> E[5 SLI / SLO]
  E --> F[6 Alerting and incidents]
  F -- postmortem actions --> A & C & D
```

## Suggested reading paths

- **Interview preparation**: the README of each group, then the case study and checklist articles.
- **Designing a multi-tenant SaaS**: 1.4 → 2.2 → 2.4 → [Multi-tenant data platform](../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md).
- **Running a public API**: 1.1 → 1.2 → 3.1 → [Rate Limiter](../06-case-design/01-common-basic-system/04-rate-limiter/README.md) → 3.3.
- **Becoming on-call ready**: 4.1 → 5.1 → 5.3 → 6.1 → 6.2.

## Related sections

- [Fault tolerance, graceful degradation and disaster recovery](../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/README.md)
- [Latency, throughput and tail latency](../02-core-concepts/02-latency-throughput-and-tail-latency/README.md)
- [API Gateway](../04-Infrastructure-Components/03-api-gateway/README.md) · [CDN and edge delivery](../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md) · [Service-to-service communication](../04-Infrastructure-Components/10-service-to-service-communication-infrastructure/README.md)
- [Metrics monitoring case](../06-case-design/01-common-basic-system/10-metrics-monitoring/README.md)
