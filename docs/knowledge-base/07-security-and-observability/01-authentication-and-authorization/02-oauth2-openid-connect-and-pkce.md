# OAuth 2.0, OpenID Connect and PKCE

## 1. What problem this solves

OAuth 2.0 (RFC 6749) is a **delegated authorization** protocol: a user lets a client application act on their behalf against a resource server, without giving the client their password. OpenID Connect (OIDC) adds an **authentication** layer on top: an ID Token that tells the client who the user is.

Distinguish three token types by their intended recipient:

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
| Server-side web app (confidential) | Authorization Code + PKCE | The server authenticates during the code exchange and proves possession of the verifier |
| SPA / mobile / desktop (public) | Authorization Code + PKCE | No client secret can be kept; PKCE binds code to the instance that started the flow |
| Backend service, no user | Client Credentials | Machine identity, scoped to the service |
| TV, CLI, IoT without browser | Device Authorization Grant (RFC 8628) | User approves on a second device |
| Service calling downstream on behalf of a user | Token Exchange (RFC 8693) | Narrow audience and scope per hop |

For new interactive clients, choose the authorization code flow rather than implicit or password grants. Use PKCE, registered redirect URIs and refresh token rotation or sender constraints where appropriate.

## 4. Authorization Code + PKCE

PKCE binds an authorization code to a verifier held by the initiating client. For each login, generate a fresh random `code_verifier` and derive `code_challenge` using `S256`. Keep the verifier out of the redirect.

A malicious app registered for the same custom URL scheme could intercept the authorization code. The code could also leak through logs or a `Referer` header. PKCE prevents anyone who intercepts the code from redeeming it without the verifier.

The authorization request includes `response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`, `code_challenge` and `code_challenge_method=S256`. For this OIDC example include `openid` in the scope and send a fresh `nonce`.

```mermaid
sequenceDiagram
  participant U as Browser
  participant C as Client
  participant AS as Auth server
  participant RS as API
  C->>C: Save verifier, state and nonce
  C->>U: Redirect to authorization endpoint
  U->>AS: Sign in and consent
  AS-->>U: Redirect with code and state
  U->>C: Return code and state
  C->>C: Validate state
  C->>AS: Exchange code with verifier
  AS->>AS: Recompute and compare challenge
  AS-->>C: Return tokens
  C->>C: Validate ID token
  C->>RS: Send access token
```

The server compares the derived challenge, not a raw hash, with the challenge bound to the code. A confidential client also authenticates at the token endpoint. The response can include a refresh token. An OAuth-only flow does not imply an ID token.

Other mandatory checks:

- Validate the session-bound `state` on return and check the OIDC `nonce` in the ID token against the original login request.
- **Exact redirect URI matching** — wildcard or prefix matching turns the AS into an open redirector that leaks codes.
- Validate the ID Token: signature, `iss`, `aud` includes the client ID, `exp`, `nonce`.

## 5. Scopes vs permissions

A scope (`orders:read`) limits what the **client** may do on the user's behalf. It does not grant anything the **user** cannot do. The effective permission is the intersection:

**Allow only if** the user has the resource permission, the client has the required scope and tenant policy permits the action.

A common bug is checking only the scope: "Token has `orders:read`, so return order 123" — without checking that order 123 belongs to this user's tenant. That is broken object-level authorization.

## 6. Token Exchange across a call chain

```mermaid
flowchart LR
  U["User Token<br/>aud=gateway"] --> G[Gateway]
  G -->|orders token| O[Orders Service]
  O -->|payments token| P[Payments Service]
```

At each hop the caller asks the authorization server for a token restricted to the next API and required scopes. A delegation token can identify the acting service in `act`. Do not forward a gateway-only token to downstream services.

## 7. Federation and enterprise SSO

B2B products may need to accept customers' own IdPs (OIDC or SAML 2.0), map external groups to internal roles, and provision users (SCIM, RFC 7644). Design implications:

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
