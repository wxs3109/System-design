# Bulkhead, Circuit Breaker & Graceful Degradation

## Bulkheads limit the impact of failures

A bulkhead isolates resources so one failure cannot consume every worker or connection. Choose an isolation boundary that matches the failure:

- **Dependency:** give recommendations and payments separate connection pools.
- **Route:** reserve login concurrency so batch exports cannot use every thread.
- **Tenant:** cap each tenant's share of worker capacity.
- **Workload:** use separate queues and worker pools for interactive and offline work.
- **Shard or zone:** isolate resource pools so unrelated traffic can continue.
- **Control plane:** let the data plane use a validated snapshot within its safety window when configuration updates stop.

Dedicated pools can leave capacity idle and require separate monitoring. Split them by priority and failure impact, not by every small feature.

### Example: API Gateway

Slow reports can exhaust a shared gateway connection pool and block login or payment callbacks. Reserve capacity for critical routes and isolate reporting connections. See [API Gateway: overload protection](../../06-case-design/01-common-basic-system/02-api-gateway/04-timeout-retry-and-fault-degradation.md#overload-protection-sequence).

## Circuit breaker states and recovery probes

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: Failure threshold reached
    Open --> HalfOpen: Cooldown ends
    HalfOpen --> Closed: Probes succeed
    HalfOpen --> Open: Probe fails
```

- **Closed:** admit calls and track error and slow-call rates.
- **Open:** fail fast or serve an approved fallback without calling the dependency.
- **Half-open:** admit a bounded number of probes to test recovery.

### When to use a circuit breaker

A breaker helps when persistent timeouts or connection errors tie up scarce resources. Failing fast frees those resources and gives the dependency a chance to recover.

### Limits of circuit breakers

- Invalid requests and authorization denials usually say nothing about dependency health.
- A database pool may need concurrency limits and query timeouts more than a breaker.
- At low volume, one failure can dominate a percentage threshold.
- A breaker does not replace rate limiting, bulkheads or capacity planning.

### Configuration Notes

- Use a sliding window and require enough samples before opening.
- Distinguish timeouts, server errors, throttling and client cancellations.
- Bound concurrent half-open probes.
- Monitor the distribution of breaker states across instances.
- Ramp traffic up gradually so simultaneous probes do not overload the recovering service.
- Record rejected calls and probe outcomes.

## Graceful degradation must protect invariants

When a dependency is unavailable, offer a reduced result only if the contract permits it. Make degraded results visible to callers and metrics.

| Scenario | Fallback | Why |
|---|---|---|
| Recommendation service failed | Returning popular content or no personalized feed | Content relevance decreased, but core reading is still available |
| Comment count failed | Do not display count yet | Does not affect factual content |
| Routing control plane unavailable | Use the last validated snapshot within its safety window | Keeps safe routes working without serving expired policy |
| Log backend blocked | Buffer within limits and sample disposable access logs | Preserve required audit records separately |
| Authorization information cannot be confirmed | Sensitive operations are denied | Availability cannot be exchanged for unauthorized access |
| Inventory authority is unreachable | Refuse to confirm ticket sales and display "possibly changed" seat maps | Prevent overbooking |
| Unknown payment outcome | Show pending and allow a status query | Avoid claiming success or charging again. |

### Choosing a fallback

1. What business invariants must still hold after a dependency fails?
2. Could stale data authorize the wrong user, misstate a balance or oversell inventory?
3. Can users recognize a degraded or provisional result?
4. When does a fallback expire, and how is it corrected after recovery?
5. Are fallback paths regularly rehearsed?

### Fail-open and fail-closed

- **Fail open:** allow the operation without the missing check only if policy explicitly permits it.
- **Fail closed:** reject when a required check is unavailable, as with authorization, funds or inventory confirmation.

Choose the failure policy per operation. A recommendation can be omitted; a required access check cannot.

## Isolation and fallback checklist

- Is critical and non-critical traffic segregated? Are tenants isolated from each other?
- Which failures count toward opening the breaker? What sample size and probe concurrency are required?
- For each unavailable dependency, should the service reject, use cached data, become read-only or defer work?
- Could failing open violate an access, payment or inventory rule?
- Can users recognize a degraded response, and are its expiry and recovery rules clear?
