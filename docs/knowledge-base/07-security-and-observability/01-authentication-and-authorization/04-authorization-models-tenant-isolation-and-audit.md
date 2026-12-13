# Authorization Models, Tenant Isolation and Audit

## 1. What problem this solves

Authentication tells you the caller is `user-42`. Authorization must answer `can(user-42, "export", report-991)?` — fast, consistently, for every API, and with a record of the answer. Most real data breaches in APIs are authorization bugs, not crypto failures: OWASP API Security Top 10 (2023) lists Broken Object Level Authorization (API1) and Broken Function Level Authorization (API5).

## 2. Models

| Model | Decision based on | Strengths | Weaknesses |
|---|---|---|---|
| ACL | Per-resource list of principals | Simple, explicit | Explodes in size; hard to answer "what can user X access?" |
| **RBAC** | User → roles → permissions | Easy to reason and audit; maps to org charts | Role explosion when context matters ("editor of project A but viewer of B") |
| **ABAC** | Attributes of subject, resource, action, environment | Expresses context: tenant, region, classification, time, device posture | Policies harder to audit; attribute freshness matters |
| **ReBAC** | Relationship graph (user member-of team, team owner-of folder, folder parent-of doc) | Natural for sharing and hierarchies; Google Zanzibar style | Needs a graph store and consistency handling |

Real systems combine them: RBAC for coarse functions ("billing admin"), ReBAC for document sharing, ABAC conditions for tenant and data classification.

```text
allow if
  principal.tenant == resource.tenant                         # ABAC: isolation
  and has_relation(principal, "editor", resource.folder)      # ReBAC: sharing
  and action in role_permissions(principal.role)              # RBAC: function
  and (resource.classification != "restricted" or principal.mfa_age < 15m)
```

## 3. Where the decision runs

```mermaid
flowchart LR
  C[Client] --> G[Gateway<br/>authn + coarse scope check]
  G --> S[Service<br/>PEP: enforces]
  S -- "can(sub, action, resource)?" --> P[Policy Decision Point<br/>OPA / Cedar / Zanzibar-style]
  P --> R[(Relationships<br/>and attributes)]
  S --> D[(Data store<br/>tenant filter / RLS)]
```

- **Policy Enforcement Point (PEP)** sits in the service that owns the resource — only it knows the resource's tenant and owner after loading it.
- **Policy Decision Point (PDP)** can be a library (embedded OPA, Cedar) for low latency or a central service for shared relationship data. Central PDPs must be treated as tier-0: cache decisions briefly, replicate per region, define Fail Closed behaviour.
- **Policy as code**: policies versioned, reviewed and tested like code; decisions logged with the policy version.

### Consistency of permission changes

Removing a user from a folder and then adding a secret document must not let the user see that document ("new enemy problem" from the Zanzibar paper). Zanzibar solves it with consistency tokens (zookies): content writes record the ACL snapshot version, and checks evaluate at least that fresh. Simpler systems accept a bounded propagation delay and make revocation paths read-your-writes.

## 4. Least privilege in practice

- Default deny; permissions granted to roles, roles to groups, groups to users.
- Separate **read**, **write**, **admin** and **export** — export (bulk data out) is a different risk than read.
- **Just-in-time elevation** for operators: request, approve, time-boxed grant, automatically expires, fully audited ("break-glass" for emergencies with extra alerting).
- Service identities get only the routes they call (see the policy example in [Service-to-Service Identity and mTLS](03-service-to-service-identity-and-mtls.md)).
- Periodic **access review**: list who has what, remove unused grants (use last-used telemetry).

## 5. Tenant isolation

Multi-tenant isolation is an authorization property enforced at several layers so that one bug does not leak data across tenants.

| Layer | Mechanism | Defence against |
|---|---|---|
| Identity | Tenant ID in Token, resolved at login | Wrong-tenant session |
| API | Every resource lookup keyed by `(tenant_id, id)`, never `id` alone | IDOR / BOLA |
| Data | Row-Level Security, per-tenant schema/database, per-tenant encryption key | Missing `WHERE tenant_id` in one query |
| Cache | Tenant in every cache key | Cross-tenant cache poisoning |
| Async | Tenant in every message and job; worker re-checks | Jobs processing with wrong context |
| Search / analytics | Tenant filter enforced by index alias or separate index | Aggregations leaking counts |
| Resources | Quotas per tenant | Noisy neighbour (availability isolation) |

Isolation levels (pool → bridge → silo) trade cost for blast radius; the full discussion is in the [Multi-tenant data platform](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md) case. Per-tenant keys connect to [Envelope Encryption and Key Rotation](../02-encryption-and-key-management/02-envelope-encryption-key-hierarchy-and-rotation.md): deleting a tenant's key renders its data unreadable (crypto-shredding).

**Test it**: automated cross-tenant tests that log in as tenant A and request every resource ID of tenant B must return 404 (not 403, to avoid confirming existence).

## 6. Audit logs

An audit log answers "who did what, to which resource, when, from where, and was it allowed?" It is **not** the same as the application debug log.

Minimum record:

```json
{
  "ts": "2026-12-13T08:15:02.113Z",
  "actor": {"type": "user", "id": "u-42", "tenant": "t-7", "via": "support-jit:case-881"},
  "action": "report.export",
  "resource": {"type": "report", "id": "r-991", "tenant": "t-7"},
  "decision": "allow",
  "policy_version": "2026-12-10.3",
  "source": {"ip": "203.0.113.9", "client_id": "web", "trace_id": "4bf92f35..."},
  "result": "success"
}
```

Properties:

- **Append-only and tamper-evident**: write to a store operators cannot edit (WORM object storage, hash-chained batches).
- **Separate retention** from debug logs (often years, regulatory) and separate access control.
- **Log denials too** — repeated denials are an intrusion signal.
- **Do not log secrets or full PII**; log identifiers.
- **Reliable**: audit events for privileged actions should be written in the same transaction (outbox) or the action should fail if auditing fails — "Fail Closed on audit" for admin operations. See [Reliable event publishing](../../05-general-design-patterns/03-reliable-event-publishing-path/README.md).
- Customer-facing audit logs are a product feature in B2B SaaS.

## 7. Failure modes

| Failure | Symptom | Mitigation |
|---|---|---|
| Check only at gateway | Internal call or new route skips it | Enforce at the resource owner; default deny |
| Role explosion | Thousands of roles nobody understands | Attributes/relationships for context, roles for function |
| Stale permission caches | Revoked user still has access minutes later | Short TTL, invalidation on change, consistency tokens |
| PDP outage | All requests denied or all allowed | Local cached policies, regional PDP, explicit per-action fail mode |
| Support tools bypass checks | Insider access, untraceable | Same PDP, JIT elevation, audit, customer notification |

[Previous section: Service-to-Service Identity and mTLS](03-service-to-service-identity-and-mtls.md) · [Return to the entrance of this chapter](README.md) · [Next section: Case Study and Design Checklist](05-case-study-and-design-checklist.md)
