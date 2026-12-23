# Stateless Scaling and Session Externalization

## When to keep compute stateless

Can any healthy instance validate the request, fetch the required state within the deadline and finish without implicit ordering in another process? If acknowledged results survive instance loss, a gateway, CRUD API or read aggregator can usually scale by adding interchangeable instances. The shared stores are still stateful.

## Three ways to manage sessions

### Signed token

A client presents a signed token with an expiry. Local verification works well for small, relatively stable claims when limited staleness is acceptable.

- Validate signature, issuer, audience and expiry. Plan key rotation.
- A signature does not hide the payload. Avoid sensitive or large mutable data.
- Revocation does not automatically invalidate issued tokens. For immediate revocation, check current authority or a sufficiently current revocation record. A short lifetime only bounds the exposure.

### Shared session store

Place an opaque random session ID in the cookie. Any instance can retrieve mutable state from a shared store. This makes centralized logout easier, but the store becomes a request dependency.

- Rotate the session ID on login and privilege changes.
- Define expiry, renewal, concurrent device and cross-region semantics.
- Fail closed if required authorization cannot be verified. Measure lookup latency and plan for store failure.

### Instance memory with sticky routing

Affinity can avoid remote lookups, but instance failure, scaling or deployment can discard the session. Use it only if losing the state is acceptable or a recovery source exists. Routing is not persistence.

## When local caching is compatible with stateless compute

Losing a cache should change performance, not business facts. Refill misses from the authority, tolerate version differences only where permitted and recheck sensitive visibility decisions. Protect the origin with jittered expiry, request coalescing, bounded concurrency and selective prewarming.

A balance updated only in a local cache is authoritative state, regardless of its label. A process restart would lose money.

## Limits of horizontal scaling

Adding instances does not increase database throughput, downstream quotas or a hot key's capacity. It can increase connection pressure and fan-out. Track queue length, p99, errors, pool occupancy and tenant skew. Limit aggregate connections and the rate at which new instances start.

## API Gateway: configuration and rate limiting

```mermaid
flowchart TD
    C[Control plane] -->|Versioned snapshot| G[Gateway]
    R[Request] --> G
    G -->|Allocated share| L[Local quota]
    G -->|Global check| S[Shared counter]
```

A gateway can use a validated local configuration while the control plane is briefly offline, subject to a freshness limit. The two rate-limiting paths are alternatives. A precise global count needs coordination. Allocating bounded quota blocks locally reduces round trips but can leave capacity stranded at idle gateways. See [API Gateway: Control Plane and Data Plane](../../06-case-design/01-common-basic-system/02-api-gateway/02-control-plane-and-data-plane.md).
