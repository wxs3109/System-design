# Authentication and Authorization

**Authentication** answers "who is calling?" and **Authorization** answers "may this caller do this action on this resource, right now?" In a system design they are not a login page; they are a chain of trust that crosses the browser, the edge, the API Gateway, internal services and the data layer. Each hop either carries an identity forward or silently drops it.

Answers in this chapter:

- Which identities exist in a system (end users, services, devices, workloads, operators) and how each one proves itself;
- When to use server-side Sessions, self-contained Tokens (JWT), opaque Tokens or API Keys, and how to revoke each;
- Which OAuth 2.0 / OpenID Connect flow fits which client, and why PKCE is important for public clients using authorization codes;
- How services authenticate each other (mTLS, workload identity, Token Exchange) without long-lived shared secrets;
- How RBAC, ABAC and relationship-based models express least privilege and tenant isolation, and where the check must run;
- How to make every privileged decision auditable.

## Topics

1. [Identities, Sessions and Tokens](01-identities-sessions-and-tokens.md)
2. [OAuth 2.0, OpenID Connect and PKCE](02-oauth2-openid-connect-and-pkce.md)
3. [Service-to-Service Identity and mTLS](03-service-to-service-identity-and-mtls.md)
4. [Authorization Models, Tenant Isolation and Audit](04-authorization-models-tenant-isolation-and-audit.md)
5. [Case Study and Design Checklist](05-case-study-and-design-checklist.md)

## Quick design questions

1. List every **principal type**: human user, service, device, batch job, support operator. Each needs its own credential and lifetime.
2. For each request path, where is identity **established** (login, mTLS handshake) and where is it only **verified** (signature check, introspection)?
3. What is the **revocation latency**: if a credential is stolen or a user is disabled, how many seconds or minutes does access continue?
4. Where does the **authorization decision** run, and does it see the resource's tenant and owner, not just the caller's role?
5. Can a support engineer or a batch job **bypass** the normal check, and is that path audited?
6. What happens when the identity provider or policy service is **down**: Fail Open or Fail Closed, per action?

## Core trade-offs

| Choice | Main Benefits | Main Costs | Common Scenarios |
|---|---|---|---|
| Server-side Session + cookie | Central revocation with bounded cache lag, small cookie | Session store on hot path, cross-region replication | Browser web apps, first-party sites |
| Self-contained JWT access Token | Verification is local, no lookup per request | Revocation waits for expiry; claims go stale | Microservice APIs, short-lived access |
| Opaque Token + introspection | Central revocation, no claim leakage | Introspection call per request (cacheable) | Third-party APIs, high-risk actions |
| API Key | Simple for machine clients | Long-lived bearer secret, coarse scope | Server-to-server integrations, developer APIs |
| mTLS / workload identity | No shared secrets, cryptographic service identity | Certificate issuance and rotation infrastructure | Internal east-west traffic |

## Key principle

Authenticate once at the edge, but **authorize at the resource**. The edge can reject obviously invalid credentials cheaply; only the service that owns the data knows which tenant and owner a row belongs to, so the final "may I?" decision must be made — or at least enforced — there.

Related: [API Gateway](../../04-Infrastructure-Components/03-api-gateway/README.md), [Service-to-service communication](../../04-Infrastructure-Components/10-service-to-service-communication-infrastructure/README.md), [Multi-tenant data platform](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md).
