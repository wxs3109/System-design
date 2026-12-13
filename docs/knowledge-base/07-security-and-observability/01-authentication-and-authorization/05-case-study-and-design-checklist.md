# Case Study and Design Checklist

## 1. Case: B2B document platform with web, mobile, public API and support tooling

Requirements: customers sign in with their own corporate IdP; documents are shared with users and teams; a public API is used by integrations; support staff occasionally need to see a customer's workspace; regulators require an access trail.

### Design

```mermaid
flowchart TB
  subgraph Clients
    W[Web SPA] --> BFF[Backend-for-Frontend<br/>HttpOnly session cookie]
    M[Mobile app<br/>Auth Code + PKCE]
    I[Integration<br/>Client Credentials / API Key]
  end
  BFF --> GW[API Gateway<br/>verify Token, rate limit]
  M --> GW
  I --> GW
  GW -- internal JWT: sub, tenant, scopes --> DOC[Document Service]
  DOC -- mTLS --> SHARE[Sharing Service<br/>ReBAC graph]
  DOC --> DB[(Docs DB<br/>RLS by tenant)]
  DOC --> AUD[(Audit log<br/>append-only)]
  SUP[Support console<br/>SSO + JIT elevation] --> GW
  IDP[Customer IdP<br/>OIDC / SAML + SCIM] --> AS[Authorization Server]
  AS --> BFF
  AS --> M
```

Decisions:

| Question | Decision | Reason |
|---|---|---|
| Web credential | BFF with server-side session; SPA never sees Tokens | XSS cannot steal Tokens; instant logout |
| Mobile credential | Auth Code + PKCE, refresh Token in secure enclave storage, rotated | Public client; long sessions with revocation |
| Integrations | Client Credentials per tenant; API Keys only as legacy, hashed, prefixed | Scoped, rotatable machine identity |
| Access Token | JWT (RFC 9068), 10 min, `aud` per API | Local verification at scale |
| Revocation | Refresh Token revocation + per-user `revoked_at` checked at gateway | Disable user within seconds |
| Internal calls | mTLS identity + gateway-issued internal context Token | Service and user identity both checked |
| Authorization | RBAC for functions, ReBAC for sharing, ABAC tenant condition everywhere | Matches the domain |
| Tenant isolation | `(tenant_id, id)` keys, RLS, tenant-scoped cache keys, cross-tenant test suite | Defence in depth |
| Support access | JIT grant tied to a ticket, 1 h, read-only by default, visible in customer audit log | Least privilege and transparency |
| Deprovisioning | SCIM delete → revoke sessions and refresh Tokens | Leavers lose access promptly |

### Walk-through: "user removed from team while viewing a doc"

1. Admin removes user from team in the Sharing Service; the relationship write returns a consistency token.
2. Document Service caches decisions for 5 s; next request after expiry is denied.
3. Open WebSocket sessions receive a revocation event and close the document.
4. Audit log records both the membership change and the subsequent denial.

Acceptable propagation is a product decision (here ≤ 5 s); state it explicitly.

## 2. Common mistakes

| Presentation | Missing question | Should be added |
|---|---|---|
| "We use JWT so it is stateless and secure" | How do you revoke? | Short lifetime, refresh rotation, denylist / `revoked_at` |
| "The gateway checks auth" | Who checks the object belongs to the tenant? | Resource-level checks in the owning service |
| "Internal network is trusted" | What if one pod is compromised? | mTLS identity + default-deny service policy |
| "Roles are in the Token" | How fast do role changes apply? | Look up volatile permissions or shorten lifetime |
| "Admins can do anything" | Is it audited and time-boxed? | JIT elevation, break-glass alerts |
| "Store Token in localStorage" | XSS impact | HttpOnly cookie / BFF |
| "OAuth implicit flow for SPA" | Deprecated | Auth Code + PKCE |

## 3. Design checklist

Identity

- [ ] Every principal type listed with its credential, lifetime and rotation.
- [ ] Phishing-resistant MFA available, required for admins.
- [ ] Session IDs random, `HttpOnly; Secure; SameSite`, rotated on login and elevation.

Tokens and OAuth

- [ ] Flow per client type; PKCE `S256` for all authorization code flows; exact redirect URIs.
- [ ] JWT: pinned algorithms, `aud` checked, small claims, `kid` rotation with overlap.
- [ ] Revocation latency stated and met (refresh rotation, reuse detection, denylist).
- [ ] API Keys hashed, prefixed, scoped, multiple per client, last-used tracked.

Services

- [ ] mTLS or workload identity on all east-west traffic, strict mode.
- [ ] Default-deny service-to-service policy reviewed as code.
- [ ] End-user context propagated by signed Token, not bare headers.

Authorization

- [ ] Decision at resource owner; model (RBAC/ABAC/ReBAC) justified.
- [ ] Tenant enforced at API, data, cache, async and search layers; cross-tenant tests in CI.
- [ ] Policy versioned; PDP fail mode defined per action.

Audit

- [ ] Privileged and data-export actions audited with actor, resource, decision, policy version, trace ID.
- [ ] Audit store append-only, separate retention and access.
- [ ] Support/operator access JIT and visible to the customer.

## 4. Review questions

- A refresh Token leaks from a phone backup. How do you detect it and what is revoked?
- The IdP is down for 30 minutes. Who can still work, and who cannot?
- A new internal service is deployed. What prevents it from calling the payments API?
- A developer forgets `WHERE tenant_id = ?` in one query. Which layer still stops the leak?
- How would you prove to an auditor who read customer X's data last quarter?

[Previous section: Authorization Models, Tenant Isolation and Audit](04-authorization-models-tenant-isolation-and-audit.md) · [Return to the entrance of this chapter](README.md)
