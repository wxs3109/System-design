# Identities, Sessions and Tokens

## 1. What problem this solves

HTTP is stateless, so every request must carry proof of who sent it. The design question is not "cookie or JWT" in the abstract but: **where does the proof of identity live, how expensive is it to verify, and how quickly can it be taken away?**

## 2. Principal types

| Principal | Proves itself with | Typical lifetime | Notes |
|---|---|---|---|
| Human user | Password + MFA, passkey (WebAuthn/FIDO2), federated IdP | Session hours–days | Phishing-resistant MFA (passkeys) is the current baseline for high-value accounts |
| Device | Device certificate, attestation, device-bound Token | Months, rotated | IoT, mobile device binding |
| Service / workload | mTLS certificate, platform workload identity | Minutes–hours | See [Service-to-Service Identity](03-service-to-service-identity-and-mtls.md) |
| Third-party integration | OAuth client credentials, API Key | Key months; Token minutes | Scope it to one tenant |
| Operator / support | Corporate SSO + just-in-time elevation | Minutes–hours | Must be audited separately |

Never let one credential type serve two principal types. A "service account" that humans also log in with makes audit and revocation meaningless.

## 3. Server-side Session

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as App
  participant S as Session Store
  B->>A: POST /login (password + MFA)
  A->>S: create session {user, tenant, mfa_at, expires}
  A-->>B: Set-Cookie: sid=random; HttpOnly; Secure; SameSite=Lax
  B->>A: GET /orders (Cookie sid)
  A->>S: lookup sid
  S-->>A: user, tenant
```

- The cookie holds only a random, high-entropy ID (≥128 bits). Everything else stays on the server.
- **Revocation is instant**: delete the row. "Log out of all devices" is a delete by user ID.
- Cost: a Session Store lookup on every request. It is usually a replicated key-value store with a local cache of a few seconds. This is exactly the "Session external" pattern from [Stateless Scaling and Session external](../../02-core-concepts/04-stateless-and-stateful-service/02-stateless-scaling-and-session-external.md).
- Cookie flags: `HttpOnly` (no JavaScript access), `Secure`, `SameSite=Lax` or `Strict` (CSRF mitigation), a `__Host-` prefix to pin it to the origin. State-changing requests still need CSRF protection when `SameSite` is not enough (OWASP CSRF Prevention Cheat Sheet).
- Rotate the session ID on login and on privilege change (session fixation defence).
- Two timeouts: **idle timeout** (e.g. 30 min) and **absolute timeout** (e.g. 12 h or 30 days with re-auth for sensitive actions).

## 4. Self-contained Tokens (JWT)

A JWT (RFC 7519) is a signed JSON claim set. RFC 9068 defines a profile for OAuth access Tokens in JWT format: `iss`, `sub`, `aud`, `exp`, `iat`, `jti`, `client_id`, `scope`.

Verification is local: check signature against the issuer's public key (fetched from a JWKS endpoint and cached), then `iss`, `aud`, `exp`, `nbf`. No network call per request — this is why JWTs suit high-fan-out microservices.

Mandatory hygiene (RFC 8725, JWT Best Current Practices):

- Pin allowed algorithms (`RS256`, `ES256`, `EdDSA`); reject `alg: none` and never let the Token choose between symmetric and asymmetric verification.
- Always check `aud`, so a Token minted for service A cannot be replayed to service B.
- Keep claims small and non-sensitive: JWTs are signed, not encrypted, and they end up in logs.
- Use `kid` to support key rotation; the JWKS publishes old and new keys during overlap.

### The revocation problem

A JWT is valid until `exp`. Options, from cheapest to strongest:

| Technique | Revocation latency | Cost |
|---|---|---|
| Short access Token lifetime (5–15 min) + refresh Token | ≤ Token lifetime | Refresh traffic to the auth server |
| Denylist of `jti` or `sub` checked at the gateway | Seconds (propagation) | A replicated set; must hold entries until their `exp` |
| "Tokens issued before T are invalid" per user (`iat` < `revoked_at[sub]`) | Seconds | One small lookup per user, cacheable |
| Opaque Token + introspection (RFC 7662) | Immediate | A call per request, usually cached for seconds |

The usual production answer: **short-lived JWT access Tokens + server-tracked refresh Tokens**. The refresh Token is the revocable, stateful part; it is rotated on every use and refresh-Token reuse detection revokes the whole family (a stolen refresh Token used twice reveals the theft).

### Stale claims

Putting `roles` into a 1-hour JWT means a demoted admin stays admin for up to an hour. Put **identity** in the Token and look up **fast-changing permissions** at decision time, or keep the Token lifetime shorter than the acceptable permission-propagation delay.

## 5. Sender-constrained Tokens

A bearer Token works for anyone who holds it. Sender-constraining binds it to a key the client holds:

- **mTLS-bound Tokens** (RFC 8705): the Token contains the client certificate thumbprint.
- **DPoP** (RFC 9449): the client signs each request with a private key; the Token contains the key thumbprint.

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
| `localStorage` | Readable by any injected script | None | Avoid for long-lived Tokens |
| Memory only + Backend-for-Frontend (BFF) | Token never reaches the browser | Cookie to BFF | Preferred for SPAs per the IETF browser-based apps BCP |

## 8. Failure modes

- **Session store outage** logs everyone out or blocks all requests. Decide per path: read-only browsing may Fail Open on a cached session; payments must Fail Closed.
- **JWKS fetch failure** during key rotation: verifiers reject all Tokens signed with the new key. Cache keys, refresh on unknown `kid` with rate limit, publish new keys before signing with them.
- **Clock skew** makes fresh Tokens "not yet valid". Allow a small leeway (≤60 s).
- **Token in URL** leaks via Referer and access logs. Never put credentials in query strings.

[Return to the entrance of this chapter](README.md) · [Next section: OAuth 2.0, OpenID Connect and PKCE](02-oauth2-openid-connect-and-pkce.md)
