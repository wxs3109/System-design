# Service-to-Service Identity and mTLS

## 1. What problem this solves

"It is inside the VPC, so it is trusted" fails as soon as one workload is compromised: the attacker can then call every internal API. **Zero Trust** (NIST SP 800-207) replaces network location with per-request identity: every service proves who it is, and every receiver decides whether that caller may perform that action.

## 2. Options for workload identity

| Mechanism | How it works | Weaknesses |
|---|---|---|
| Shared secret / static API Key in config | Caller sends secret header | Leaks in repos and logs; rotation is a coordinated deploy |
| Network allowlist (IP, security group) | Only trusted subnets can connect | IPs are not identities; pods share and reuse IPs |
| **mTLS with short-lived certificates** | Both sides present X.509 certs during TLS handshake | Needs a CA and automated rotation |
| Platform workload identity (cloud managed identity, Kubernetes service account tokens) | Platform issues signed Tokens to the workload | Tied to one platform; must be exchanged for cross-cloud use |
| SPIFFE / SPIRE | Platform-neutral identity `spiffe://trust-domain/ns/x/sa/y`, delivered as X.509-SVID or JWT-SVID | Another control-plane component to operate |

## 3. How mTLS works

In ordinary TLS only the server presents a certificate. In mutual TLS the server also requests a client certificate, and each side validates the other's chain against a trusted CA.

```mermaid
sequenceDiagram
  participant A as Service A (sidecar)
  participant B as Service B (sidecar)
  A->>B: ClientHello
  B-->>A: ServerHello, Certificate(B), CertificateRequest
  A->>A: verify B chain + SAN = spiffe://prod/ns/pay/sa/payments
  A->>B: Certificate(A), CertificateVerify
  B->>B: verify A chain; extract identity spiffe://prod/ns/shop/sa/orders
  B->>B: authorization policy: may orders call POST /charge?
  A->>B: encrypted application data
```

Key design points:

- **Identity is in the SAN** (URI SAN for SPIFFE), not the CN. The receiver authorizes on that identity, not on "has any valid cert".
- **Short lifetimes** (hours) remove the need for CRL/OCSP revocation in most internal cases; a compromised workload's cert simply expires. Rotation is automatic and continuous, driven by an agent or the mesh.
- **Encryption and authentication come together**, which also satisfies "encrypt in transit" for internal traffic (see [Encryption in transit and at rest](../02-encryption-and-key-management/01-encryption-in-transit-and-at-rest.md)).

## 4. Service mesh vs library

| Approach | Pros | Cons |
|---|---|---|
| Sidecar or node proxy mesh (Istio, Linkerd, ambient modes) | No app code change; uniform policy, telemetry, retries | Extra hop latency and resources; debugging through proxies |
| Library / gRPC built-in TLS | Fewer moving parts, lower latency | Every language stack must implement rotation and policy |

Mesh traffic and policy are covered in [Service-to-service communication](../../04-Infrastructure-Components/10-service-to-service-communication-infrastructure/README.md). Here the key point is: mTLS gives **who the calling service is**; it does not give **which end user** it is acting for.

## 5. Carrying the end user through the chain

Combine both layers:

```text
Transport: mTLS -> caller service = orders
Application: Authorization: Bearer <token aud=payments, sub=user-42, act=orders, tenant=t-7>
Decision:    service orders may call /charge  AND  user-42 in tenant t-7 may pay order 991
```

Patterns:

- **Token Exchange per hop** (see [OAuth 2.0, OpenID Connect and PKCE](02-oauth2-openid-connect-and-pkce.md)) — strongest, adds an AS round trip (cacheable).
- **Gateway-signed internal context**: the edge verifies the external Token and issues a short internal JWT with normalized claims (`sub`, `tenant`, `scopes`). Simple and fast; all services trust one internal issuer.
- **Plain header `X-User-Id`** — only safe if every receiver accepts it exclusively from mTLS-authenticated trusted callers. One misconfigured ingress turns it into user impersonation. Avoid.

## 6. Policy between services

Write service-to-service authorization as data, not code:

```yaml
# illustrative mesh authorization policy
target: payments
rules:
  - from: spiffe://prod/ns/shop/sa/orders
    to: { methods: [POST], paths: ["/v1/charges"] }
  - from: spiffe://prod/ns/ops/sa/refund-worker
    to: { methods: [POST], paths: ["/v1/refunds"] }
default: deny
```

Default deny, explicit allow per caller and route. The policy file becomes the **service dependency graph you can review**.

## 7. Failure modes

- **CA or issuer outage**: existing certs keep working until expiry. Lifetime must exceed the longest tolerable CA outage (e.g. 24 h certs rotated every 12 h gives a 12 h buffer).
- **Trust bundle rotation**: rotating the root CA requires publishing the new root to all verifiers before issuing leaf certs from it — the same overlap pattern as JWKS rotation.
- **Permissive mode left on**: meshes often start in "accept plaintext too" mode for migration; forgetting to switch to strict mode leaves a bypass.
- **Wildcard policy**: `from: *` in one rule silently restores flat network trust.
- **Debug ports and admin endpoints** (metrics, profiling) not behind the same policy.

[Previous section: OAuth 2.0, OpenID Connect and PKCE](02-oauth2-openid-connect-and-pkce.md) · [Return to the entrance of this chapter](README.md) · [Next section: Authorization Models, Tenant Isolation and Audit](04-authorization-models-tenant-isolation-and-audit.md)
