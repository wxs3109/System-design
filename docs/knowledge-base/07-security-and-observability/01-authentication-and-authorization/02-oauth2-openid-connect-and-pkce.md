# OAuth 2.0, OpenID Connect and PKCE

## 1. What problem this solves

OAuth 2.0 (RFC 6749) is a **delegated authorization** protocol: a user lets a client application act on their behalf against a resource server, without giving the client their password. OpenID Connect (OIDC) adds an **authentication** layer on top: an ID Token that tells the client who the user is.

Keep the two straight:

- **Access Token** — for the resource server (API). Audience is the API.
- **ID Token** — for the client. Proves the login event. Never send it to an API as an access Token.
- **Refresh Token** — for the authorization server only. Gets new access Tokens.

## 2. Roles

| Role | Example |
|---|---|
| Resource owner | The end user |
| Client | Web app, SPA, mobile app, CLI, backend job |
| Authorization server (AS) | Your IdP (Entra ID, Okta, Keycloak, Auth0, in-house) |
| Resource server (RS) | Your APIs |

## 3. Choosing a flow

| Client type | Flow | Why |
|---|---|---|
| Server-side web app (confidential) | Authorization Code + PKCE | Code exchanged with client secret on the back channel; PKCE now recommended for all clients |
| SPA / mobile / desktop (public) | Authorization Code + PKCE | No client secret can be kept; PKCE binds code to the instance that started the flow |
| Backend service, no user | Client Credentials | Machine identity, scoped to the service |
| TV, CLI, IoT without browser | Device Authorization Grant (RFC 8628) | User approves on a second device |
| Service calling downstream on behalf of a user | Token Exchange (RFC 8693) | Narrow audience and scope per hop |
| ~~Implicit~~, ~~Resource Owner Password~~ | Deprecated | Omitted from the OAuth 2.1 draft; RFC 9700 says implicit SHOULD NOT and password grant MUST NOT be used |

RFC 9700 (OAuth 2.0 Security Best Current Practice, 2025) and the OAuth 2.1 draft consolidate the rules: use Authorization Code with PKCE, exact redirect URI matching, no Tokens in URL fragments, refresh Token rotation or sender-constraining for public clients.

## 4. Authorization Code + PKCE

PKCE (RFC 7636) defends against **authorization code interception**: on mobile, a malicious app can register the same custom URL scheme and receive the code; in browsers, codes can leak via logs or Referer.

```mermaid
sequenceDiagram
  participant U as User Agent
  participant C as Client
  participant AS as Authorization Server
  participant RS as Resource Server
  C->>C: code_verifier = random(43-128 chars)<br/>code_challenge = BASE64URL(SHA256(verifier))
  C->>U: redirect to /authorize?response_type=code&client_id&redirect_uri&scope&state&code_challenge&code_challenge_method=S256
  U->>AS: user logs in, consents
  AS-->>U: redirect to redirect_uri?code=X&state
  U->>C: code=X, state
  C->>AS: POST /token code=X, code_verifier
  AS->>AS: SHA256(verifier) == stored challenge?
  AS-->>C: access_token, id_token, refresh_token
  C->>RS: Authorization: Bearer access_token
```

An attacker who steals `code=X` does not have `code_verifier`, so the exchange fails. Always use `S256`, never `plain`.

Other mandatory checks:

- `state` (or PKCE itself, per RFC 9700) defends against CSRF on the redirect; OIDC `nonce` binds the ID Token to the session.
- **Exact redirect URI matching** — wildcard or prefix matching turns the AS into an open redirector that leaks codes.
- Validate the ID Token: signature, `iss`, `aud` = client ID, `exp`, `nonce`.

## 5. Scopes vs permissions

A scope (`orders:read`) limits what the **client** may do on the user's behalf. It does not grant anything the **user** cannot do. The effective permission is the intersection:

```text
allowed = user_permissions(resource) ∩ client_scopes ∩ tenant_policy
```

A common bug is checking only the scope: "Token has `orders:read`, so return order 123" — without checking that order 123 belongs to this user's tenant. That is Broken Object Level Authorization, #1 in the OWASP API Security Top 10.

## 6. Token Exchange across a call chain

```mermaid
flowchart LR
  U[User Token<br/>aud=gateway] --> G[Gateway]
  G -- exchange: aud=orders, scope narrowed --> O[Orders Service]
  O -- exchange: aud=payments, act=orders --> P[Payments Service]
```

Forwarding the user's original broad Token to every downstream service means any compromised service can call any other with full user power. Token Exchange mints a new Token per hop with a narrow `aud`, and the `act` claim records the delegation chain for audit.

## 7. Federation and enterprise SSO

B2B products must accept customers' own IdPs (OIDC or SAML 2.0), map external groups to internal roles, and provision users (SCIM, RFC 7644). Design implications:

- The **tenant is resolved before login** (by domain, subdomain or explicit choice) so the right IdP is used.
- Deprovisioning in the customer's IdP must reach you: SCIM delete, or short session lifetime plus re-check against the IdP.
- Never trust an email claim from an IdP that does not own that domain; key identities by `(iss, sub)`.

## 8. Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| AS outage | No new logins, no refresh | Long enough access Token lifetime to ride short outages; multi-region AS; existing sessions keep working |
| Refresh Token stolen from device | Long-term account access | Rotation + reuse detection; sender-constrain with DPoP |
| Open redirect on client | Code or Token leaks to attacker | Exact redirect URI match; no open redirects anywhere on the domain |
| Mix-up across multiple AS | Code sent to wrong AS | `iss` parameter in authorization response (RFC 9207) |
| Consent phishing | User grants broad scopes to malicious app | Admin consent policies, verified publishers, scope review |

[Previous section: Identities, Sessions and Tokens](01-identities-sessions-and-tokens.md) · [Return to the entrance of this chapter](README.md) · [Next section: Service-to-Service Identity and mTLS](03-service-to-service-identity-and-mtls.md)
