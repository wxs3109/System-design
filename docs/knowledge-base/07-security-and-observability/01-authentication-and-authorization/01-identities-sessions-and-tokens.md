# Identities, Sessions and Tokens

## 1. What problem this solves

HTTP is stateless, so each authenticated request needs a way to establish caller identity. The design question is not "cookie or JWT" in the abstract but: **where does the proof of identity live, how expensive is it to verify, and how quickly can it be taken away?**

## 2. Principal types

| Principal | Proves itself with | Typical lifetime | Notes |
|---|---|---|---|
| Human user | Password + MFA, passkey (WebAuthn/FIDO2), federated IdP | Session hours–days | Phishing-resistant MFA (passkeys) is the current baseline for high-value accounts |
| Device | Device certificate, attestation, device-bound Token | Months, rotated | IoT, mobile device binding |
| Service / workload | mTLS certificate, platform workload identity | Minutes–hours | See [Service-to-Service Identity](03-service-to-service-identity-and-mtls.md) |
| Third-party integration | OAuth client credentials, API Key | Key months; Token minutes | Scope it to one tenant |
| Operator / support | Corporate SSO + just-in-time elevation | Minutes–hours | Must be audited separately |

Do not share one credential between distinct principals. A "service account" that humans also log in with makes audit and revocation meaningless.

## 3. Server-side Session

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as App
  participant S as Session Store
  B->>A: POST /login (password + MFA)
  A->>S: create session {user, tenant, mfa_at, expires}
  A-->>B: Set-Cookie: sid=random#59; HttpOnly#59; Secure#59; SameSite=Lax
  B->>A: GET /orders (Cookie sid)
  A->>S: lookup sid
  S-->>A: user, tenant
```

- The cookie holds only a random, high-entropy ID (≥128 bits). Everything else stays on the server.
- **Revocation:** invalidate the record in the authoritative store. For logout on all devices, invalidate every session for that user. A fresh authoritative lookup sees the change after commit, but a replica or local cache may still accept the old session.
- **Cost:** [external session storage](../../02-core-concepts/04-stateless-and-stateful-service/02-stateless-scaling-and-session-external.md#three-ways-to-manage-sessions) adds a lookup. A five-second local cache can add up to five seconds of stale access even with a consistent backing store. Bound the total delay and require fresh checks for sensitive actions.
- **Cookies:** set `HttpOnly`, `Secure` and an appropriate `SameSite` policy. A `__Host-` cookie uses `Path=/` and no `Domain` attribute. Protect state-changing requests against CSRF.
- Rotate the session ID on login and on privilege change (session fixation defence).
- Two timeouts: **idle timeout** (e.g. 30 min) and **absolute timeout** (e.g. 12 h or 30 days with re-auth for sensitive actions).

## 4. Self-contained Tokens (JWT)

JWT is a format for claims. In this design the API accepts signed JWT access tokens with claims such as `iss`, `sub`, `aud`, `exp`, `iat`, `jti`, `client_id`, `scope`.

Verification is local: check signature against the issuer's public key (fetched from a JWKS endpoint and cached), then check `iss`, `aud`, `exp` and any `nbf` constraint. No network call per request — this is why JWTs suit high-fan-out microservices.

Verification checklist for this signed-token design:

- Pin allowed algorithms (`RS256`, `ES256`, `EdDSA`); reject `alg: none` and never let the Token choose between symmetric and asymmetric verification.
- Always check `aud`, so a Token minted for service A cannot be replayed to service B.
- Keep claims small and non-sensitive: a signature alone does not hide claims. Never log tokens.
- Use `kid` to support key rotation; the JWKS publishes old and new keys during overlap.

### The revocation problem

A locally verified token can remain usable until expiry unless a verifier checks revocation state. Compare these options:

| Technique | Revocation latency | Cost |
|---|---|---|
| Short access Token lifetime (5–15 min) + refresh Token | ≤ Token lifetime | Refresh traffic to the auth server |
| Denylist of `jti` or `sub` checked at the gateway | Seconds (propagation) | A replicated set; must hold entries until their `exp` |
| "Tokens issued before T are invalid" per user (`iat` < `revoked_at[sub]`) | Seconds | One small lookup per user, cacheable |
| Opaque Token + introspection (RFC 7662) | Next fresh check plus propagation delay | A call per request unless cached, which adds staleness |

The usual production answer: **short-lived JWT access Tokens + server-tracked refresh Tokens**. The refresh Token is the revocable, stateful part; it is rotated on every use and refresh-Token reuse detection revokes the whole family (reuse can also indicate a concurrent retry).

### Stale claims

Putting `roles` into a 1-hour JWT means a demoted admin stays admin for up to an hour. Put **identity** in the Token and look up **fast-changing permissions** at decision time, or keep the Token lifetime shorter than the acceptable permission-propagation delay.

## 5. Sender-constrained Tokens

A bearer Token works for anyone who holds it. Sender-constraining binds it to a key the client holds:

- **mTLS-bound Tokens** (RFC 8705): the resource server checks the presented client certificate against the certificate binding of the access token.
- **DPoP** (RFC 9449): the client signs a proof for each request. The resource server verifies the proof against the key bound to the access token.

Use them where Token theft from logs, proxies or browser storage is a realistic threat (financial APIs, FAPI profiles).

## 6. API Keys

An API Key is a long-lived bearer secret. Make it survivable:

- Generate ≥128 bits of randomness, show it once, **store only a hash** (like a password, but a fast hash such as SHA-256 is fine because the input is high-entropy).
- Add a recognizable prefix (`sk_live_...`) so secret scanners can find leaked keys in repositories.
- Scope by tenant, environment and permission; support multiple active keys per client so rotation does not need downtime.
- Record `last_used_at` to find dead keys and to support safe revocation.
- Prefer exchanging the key for a short-lived Token at the edge, so internal services never see the long-lived secret.

## 7. Where Tokens are stored in a browser

| Storage | XSS exposure | CSRF exposure | Recommendation |
|---|---|---|---|
| `HttpOnly` cookie | Not readable by script | Needs `SameSite` / CSRF Token | Preferred for first-party web |
| `localStorage` | Readable by any injected script | Not automatically sent by the browser | Avoid for long-lived Tokens |
| Server-side backend for frontend (BFF) | Browser scripts cannot read server-held tokens but can still send requests | Protect the session cookie against CSRF | First-party web apps |

## 8. Failure modes

- **Session store outage** logs everyone out or blocks all requests. Decide per path: allow only explicitly bounded cached reads and fail closed for payments.
- **JWKS fetch failure** during key rotation: verifiers reject all Tokens signed with the new key. Cache keys, refresh on unknown `kid` with rate limit, publish new keys before signing with them.
- **Clock skew** makes fresh Tokens "not yet valid". Allow a small leeway (≤60 s).
- **Token in URL** leaks via Referer and access logs. Never put credentials in query strings.
