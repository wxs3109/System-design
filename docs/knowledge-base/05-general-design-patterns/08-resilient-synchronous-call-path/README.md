# Resilient Synchronous Calls

A synchronous caller waits for a result and inherits the latency and failure modes of its dependencies. Start with a direct call and a deadline. If the user does not need an immediate result, consider [background execution](../04-long-running-task-submission-and-execution/README.md) rather than stretching the timeout.

## Matching protection to the failure

| Pressure | Mechanism | Cost |
|---|---|---|
| Transient failure on a retry-safe operation | Bounded retry with backoff and jitter | Additional attempts and load |
| Persistent dependency failures | Circuit breaker | Thresholds, state and recovery probes |
| One dependency exhausts shared resources | Bulkhead: separate pool or concurrency quota | Less flexible resource sharing |
| Optional data unavailable | Cache or omit fields | Older or incomplete results |
| Traffic exceeds capacity | Admission control and load shedding | Explicit rejections |

See [fault tolerance and graceful degradation](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/README.md) for the principles and [service communication](../../04-Infrastructure-Components/10-service-to-service-communication-infrastructure/README.md) for proxy and client responsibilities.

## Request path and policy ownership

1. The caller sets a deadline, identifies mandatory results and supplies a stable idempotency key where needed.
2. The gateway authenticates the request, checks admission limits and forwards the remaining budget.
3. The service reserves time for local work and the response. It acquires bounded resources for each dependency.
4. A client library or proxy enforces the per-attempt timeout. Assign one layer responsibility for retries, even if several layers support them.
5. The service interprets the result and returns a complete, explicitly degraded or failed response.

A successful HTTP or RPC response means only what the API promises. For a write, distinguish durable acceptance from a committed business result. A timeout can leave the outcome unknown.

## Deadlines and per-attempt timeouts

The deadline applies to the whole request. A timeout bounds one stage or attempt. Queueing, DNS resolution, connection setup, TLS, backoff and response transmission all consume the same budget. Pass the remaining time downstream and stop unnecessary work when cancellation arrives. Cancellation does not undo an already committed effect.

### Example: an 800 ms product page deadline

After 100 ms of local work, reserve 50 ms to assemble and return the page. That leaves 650 ms for two serial calls: up to 500 ms for required product details and 150 ms for optional recommendations. If the details arrive at 600 ms, only 150 ms remain for recommendations, including retries and backoff. At 750 ms, stop waiting and return the product without recommendations.

For [parallel calls](../../02-core-concepts/02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md), decide whether all results are necessary, a quorum is meaningful or a partial result is acceptable. Waiting for every branch exposes the caller to the slowest response.

## When retries are safe

Retry a transient failure only if the operation is safe to repeat, the error is retryable and enough time and capacity remain. Respect throttling signals. Do not blindly retry invalid input, access denials, business conflicts or a dependency already overloaded by retries.

If a payment times out after transmission, look up its status by the original key. Reuse the key for a supported idempotent retry. If the outcome remains uncertain, reconcile it rather than treating a timeout as failure.

Suppose the client, gateway and service each make at most three attempts: one initial call and two retries. One request can generate $3 \times 3 \times 3 = 27$ attempts at the final dependency. Give one layer the retry policy and use a [retry budget](../../02-core-concepts/06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md) to limit additional traffic across requests.

## Circuit breakers, isolation and admission control

A **circuit breaker** opens when failures or slow calls indicate that waiting is unlikely to help. It rejects calls quickly. In the half-open state, allow a few probes. If latency and errors recover, restore traffic gradually rather than sending the whole backlog at once.

A **bulkhead** limits how many connections, threads or concurrent requests one dependency can consume. Split by dependency, tenant, priority or operation when the boundary corresponds to a real failure domain. Too many tiny pools can strand idle capacity.

**Admission control** protects the service as a whole. Reject excess work early and reserve capacity for critical requests. A healthy dependency can still need a concurrency limit; a breaker alone does not control demand.

## Fallback without changing business meaning

| Request | Permitted response | Boundary |
|---|---|---|
| Recommendations | Popular items | Mark the result as non-personalized |
| Avatar | Placeholder image | Do not delay the whole page |
| Price display | Versioned cached price within a stated age | Revalidate at purchase |
| Access check | Deny or report unavailability | Never infer permission from an error |
| Payment or stock deduction | Report an unresolved outcome when necessary | Never invent success or repeat an unverified effect |

Specify the fallback source, maximum age, omitted fields and how clients recognize the result. A degraded display must not authorize an irreversible action. Restore the primary path gradually and monitor its actual success rate.

## Verification and interview questions

Track original requests separately from attempts. Measure retry amplification, budget use, queue and connection time, service latency, timeouts, cancellations, throttling and circuit state. Inspect each pool's utilization and rejections. Measure fallback age and the effect on users, not just the HTTP success rate.

Exercise slow responses, connection failures, partial outages and recovery under normal load. Verify deadline propagation, cancellation, isolation and gradual traffic restoration.

1. Which part of the deadline remains for a second attempt?
2. Which layer owns retries, and what limits their total cost?
3. Which calls share a pool, and what happens when it fills?
4. Which errors permit stale results and which require rejection?
5. How do you resolve an uncertain write and verify recovery?
