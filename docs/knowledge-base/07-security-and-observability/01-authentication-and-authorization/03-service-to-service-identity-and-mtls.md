# Service-to-Service Identity and mTLS

## 1. What problem this solves

"It is inside the VPC, so it is trusted" fails as soon as one workload is compromised: the attacker can then call every internal API. **Zero Trust** (NIST SP 800-207) replaces network location with per-request identity: every service proves who it is, and every receiver decides whether that caller may perform that action.

## 2. Options for workload identity

| Mechanism | How it works | Weaknesses |
|---|---|---|
| Shared secret / static API Key in config | Caller sends secret header | Leaks in repos and logs; rotation is a coordinated deploy |
| Network allowlist (IP, security group) | Only trusted subnets can connect | IPs are not identities; pods share and reuse IPs |
| **mTLS with short-lived certificates** | Both sides present X.509 certs during TLS handshake | Needs a CA and automated rotation |
| Platform workload identity (cloud managed identity, Kubernetes service account tokens) | Platform issues signed Tokens to the workload | Requires federation or token exchange across trust boundaries |
| SPIFFE / SPIRE | Platform-neutral identity `spiffe://trust-domain/ns/x/sa/y`, delivered as X.509-SVID or JWT-SVID | Another control-plane component to operate |

## 3. How mTLS works

In a typical server-authenticated TLS handshake, only the server presents a certificate. In mutual TLS the server also requests a client certificate, and each side validates the other's chain against a trusted CA.

```mermaid
sequenceDiagram
  participant A as Service A (sidecar)
  participant B as Service B (sidecar)
  A->>B: Start mutual TLS
  B-->>A: Present server identity and request client identity
  A->>A: Verify trusted chain and expected service
  A->>B: Present client certificate and proof
  B->>B: Verify client identity and complete handshake
  A->>B: Send protected request
  B->>B: Authorize caller and route
```

Key design points:

- **Identity is in the SAN** (URI SAN for SPIFFE), not the CN. The receiver authorizes on that identity, not on "has any valid cert".
- **Short lifetimes** limit exposure after renewal stops. For faster containment, deny the compromised identity and terminate affected connections. Rotation is automatic and continuous, driven by an agent or the mesh.
- **Encryption and authentication come together**, which also satisfies "encrypt in transit" for internal traffic (see [Encryption in transit and at rest](../02-encryption-and-key-management/01-encryption-in-transit-and-at-rest.md)).

## 4. Service mesh vs library

| Approach | Pros | Cons |
|---|---|---|
| Sidecar or node proxy mesh (Istio, Linkerd, ambient modes) | No app code change; uniform policy, telemetry, retries | Extra hop latency and resources; debugging through proxies |
| Library / gRPC built-in TLS | Fewer moving parts, lower latency | Every language stack must implement rotation and policy |

Mesh traffic and policy are covered in [Service-to-service communication](../../04-Infrastructure-Components/10-service-to-service-communication-infrastructure/README.md#where-proxies-and-service-meshes-fit). Here the key point is: mTLS gives **who the calling service is**; it does not give **which end user** it is acting for.

## 5. Carrying the end user through the chain

1. **Transport:** mTLS authenticates the Orders service.
2. **Application:** a delegated token names Payments as the audience and identifies the user, tenant and acting service.
3. **Decision:** require both permission for Orders to call the route and permission for the user in that tenant to pay this order.

Patterns:

- **Token Exchange per hop** (see [OAuth 2.0, OpenID Connect and PKCE](02-oauth2-openid-connect-and-pkce.md#6-token-exchange-across-a-call-chain)) narrows access for each receiver at the cost of an authorization server round trip.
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
