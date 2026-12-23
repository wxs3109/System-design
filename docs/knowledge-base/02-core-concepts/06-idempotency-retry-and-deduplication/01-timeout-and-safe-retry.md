# Timeout and Safe Retry

## Timeout does not equal failure

A remote call has at least these stages:

1. The client makes a request;
2. The server receives and processes it;
3. The server commits the result;
4. The response is returned to the client.

A timeout means that the client did not receive a result by its deadline. The server may still be working, or the response may have been lost after commit.

### Example: The payment result is unknown

Suppose Alice wants to pay 100 yuan for the order `order-123`:

1. The client sends the payment request with idempotency key `pay-order-123`.
2. The service records a charge of 100 yuan and commits `payment-789: SUCCESS` with the key.
3. The response is lost. The client sees a timeout and cannot tell whether the charge succeeded.
4. A new key such as `pay-order-123-retry-1` may be treated as a new payment and cause a second charge.
5. Reusing `pay-order-123` lets the server replay `payment-789: SUCCESS` without charging again.

Treat the result as unknown, not failed. Query the original payment or reuse its key within the provider's idempotency window.

## When can you try again?

Retry a transient failure only if another attempt is safe and fits within the remaining deadline and retry budget.

| Results | Common Strategies | Reasons |
|---|---|---|
| Connection failed before the client sent any request bytes | Retry within budget | This attempt did not reach the server. |
| `408` or temporary `429` | Respect `Retry-After` and the remaining budget | The request may have timed out or been throttled. |
| `500`, `502`, `503`, `504` | Retry only transient failures of safe or idempotent operations | The server may have committed. |
| Network timeout or connection reset | Check status before repeating an unsafe operation | A lost reply can hide success. |
| `400`, `401`, `403`, `404` | Usually do not retry unchanged requests | The request, permissions or resource may need to change. |
| Optimistic concurrency conflict (`409`) | Re-read state and decide whether to merge | Retrying a stale version cannot resolve the conflict. |
| Message schema or deserialization error | Quarantine the message | Reprocessing unchanged input will generally fail again. |
| Disk full or quota exhausted | Restore capacity before retrying | Tight retries amplify failures. |

Do not wrap all exceptions as `500`; callers need to distinguish between transient failures that can be retried and permanent failures that require correction of the request.

## First set the end-to-end deadline

A timeout bounds one attempt. A deadline is the latest completion time for the whole operation. Each dependency must use the remaining budget minus a return margin. Example caps for a three-second client budget:

| Hierarchy | Upper limit example |
|---|---:|
| Client | 3,000 ms |
| Gateway | 2,500 ms |
| Service | 2,000 ms |
| Database | 1,500 ms |

Recheck the budget before every attempt. If 80 ms remain and a typical call takes 200 ms, stop retrying. Propagate cancellation where possible, but do not assume cancellation undoes committed work.

Choose timeouts from measured dependency latencies, network jitter and the end-to-end deadline. Long waits can exhaust resources. Short waits can turn healthy responses into retries.

## Exponential Backoff with Jitter

For retry $n$, cap the exponentially growing delay window at $B_{max}$:

$$
B_n=\min(B_{max}, B_0 \times 2^n)
$$

With full jitter, sample the wait for retry $n$, starting at zero:

$$
W_n \sim U(0,B_n)
$$

Jitter prevents synchronized retries. When the server specifies `Retry-After`, wait at least that long or stop if the deadline would expire first.

## Attempt limits and retry budgets

If the client, gateway and service each make up to three attempts, one user action can generate this many calls to the last dependency:

$$
3 \times 3 \times 3=27
$$

Choose one retry layer. For example, cap retries at 5% of ordinary traffic and stop when the dependency is overloaded.

## When to hedge a read

For a small fraction of slow, cancelable reads, send a second request to an equivalent replica after a measured threshold such as p95. Accept the first result that meets the consistency contract and cancel the other request. Count hedges against the extra traffic budget and disable them during overload.

## Safe retry checklist

- Is the operation safe to repeat? If the result is unknown, can I check the original status?
- Which errors are transient and which are permanent?
- What are the end-to-end deadline, per-attempt timeout and maximum attempt count?
- Which layer owns retries, and how much extra traffic can it generate?
- Do retries use backoff and jitter and respect `Retry-After`?
- Does the client stop retrying when the dependency is overloaded?
