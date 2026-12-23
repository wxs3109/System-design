# Request processing and security policy

## What steps does the request go through?

Reject invalid requests early, before expensive policy checks or forwarding:

1. Accept the connection and complete TLS.
2. Limit URL, Header and Body sizes, and reject malformed requests.
3. Generate or verify the Request ID and receive the standard Trace Context.
4. Match Host, Path, Method and API version.
5. Verify the identity and obtain the user, application or service subject.
6. Perform tenant, scope, or coarse-grained permission checks.
7. Enforce rate limiting, quotas, and concurrency limits.
8. Select a backend, propagate the remaining deadline and forward the request.
9. Record structured access logs and indicators, and return unified errors.

Return `404 Not Found` for an unknown route. For a known resource that does not allow the requested method, return `405 Method Not Allowed` with an `Allow` header listing the supported methods. Reject an oversized body with `413` and a rate-limited request with `429`. None of these needs to reach the backend.

## Authentication and Authorization

### JWT

The Gateway can cache the Identity Provider's public key and locally verify the signature, Issuer, Audience, and expiration time. In this way, normal requests do not need to call the authentication service synchronously.

### Opaque Token

If the token must be introspected remotely, short TTL caching, strict timeouts, and circuit breakers should be used. When the authentication service fails, sensitive write APIs are usually fail-closed, and public read APIs can take independent anonymous routes.

### The gateway must not trust client-supplied identity headers

Strip all client-supplied copies of internal identity headers such as `X-User-Id` and `X-Tenant-Id`. Populate them only from verified identity and authorized tenant context. Backends must accept this context only over an authenticated, trusted path from the gateway.

The gateway can check a scope such as `posts:write`. The order service must still check that the caller may access the specific order in the correct tenant.

## Rate limiting and quotas

Common dimensions include:

- IP: Protect the anonymous interface, but consider the IP shared by multiple people under NAT;
- User: limit a single user;
- API Key/Client: restrict partner applications;
- Tenant: ensure multi-tenant fairness;
- Route: protect a single expensive interface;
- Global: Protect the entire system.

Suppose a tenant may make 100 requests per minute on one route. If gateways A and B each keep their own count, 60 requests at A and 60 at B all pass: the tenant gets 120. Splitting the allowance 50/50 rejects request 51 at A even when B is idle.

A local limit protects one instance without a network call. To enforce the tenant's limit across both, have A and B check and spend the same allowance in one atomic operation: the first 100 pass and the next 20 get `429`. This adds a dependency to every check. The [Rate Limiter](../04-rate-limiter/README.md) case develops the algorithm and failure policy.

## Request rewrite policy

Normalize or add only trusted context:

- Request ID and Trace Context;
- Verified caller identity;
- Trusted chain of client IP;
- Remaining timeout budget or absolute deadline;
- Internal header required for routing to backend.

Complex JSON business conversion should not be done within Gateway. The more complex the protocol conversion, the greater the CPU consumption, release coupling, and failure surface.

## Security boundaries in logs

Exclude passwords, tokens, payment details, uploaded content and sensitive query parameters from access logs. Prefer request IDs and approved, non-sensitive diagnostic fields.
