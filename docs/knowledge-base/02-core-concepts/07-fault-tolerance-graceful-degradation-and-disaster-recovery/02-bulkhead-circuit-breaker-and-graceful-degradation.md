# Bulkhead, Circuit Breaker & Graceful Degradation

## Bulkheads limit the impact of failures

A ship has walls inside. If one part fills with water, the others stay dry. These walls are called bulkheads, and a service can have them, too.

In the last lesson, the home page took all 200 workers of the ticket shop, and buying stopped. Divide them:

| Group | Needs normally | Gets |
|---|---:|---:|
| Buying: 50 requests/s, 400 ms each | $50\times0.4=20$ | 40 |
| Everything else, such as the home page | 80 | 160 |

If recommendations hang now, the home page fills its 160 workers and becomes slow. Buying still has its 40.

It is not free. In a quiet hour, 20 or more workers for buying do nothing, and the home page may not borrow them. If you make a separate group for each of 20 small features, each gets 10 workers. Then one group is always full while others are empty. So separate what must survive from what may fail, not everything from everything.

You can draw the wall in different places:

| One of these must not harm the others | Separate |
|---|---|
| Services that you call | Connections per service |
| Customers | A maximum share per customer |
| Kinds of work | Workers for users, and other workers for exports |

### Example: API Gateway

All traffic goes through the gateway, so a wall matters most there. If slow reports take all of its connections, nobody can log in. See [API Gateway: overload protection](../../06-case-design/01-common-basic-system/02-api-gateway/04-timeout-retry-and-fault-degradation.md#overload-protection-sequence).

## Circuit breaker states and recovery probes

Recommendations are now completely down. The timeout of 100 ms works, and buying is safe. But every visitor of the home page still waits 100 ms for nothing, and 400 calls per second hit a service that is trying to start again.

After the first hundred failures, you *know* the answer. A **circuit breaker** remembers it:

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Open: Too many failures
    Open --> HalfOpen: Waiting time is over
    HalfOpen --> Closed: Test calls succeed
    HalfOpen --> Open: A test call fails
```

| State | Calls to recommendations | Home page |
|---|---|---|
| **Closed** (normal) | All of them. Count the failures | Personal concerts |
| **Open** | None, for 10 s | Popular concerts, at once |
| **Half-open** | Only 5, as a test | Popular concerts for all others |

With 400 calls per second, 10 seconds of "open" save 4,000 useless calls. The names come from electricity: a *closed* circuit lets the current flow.

### When to use a circuit breaker

It helps if a service fails for longer than a moment and if you can do something useful without it. If there is no fallback, the breaker only makes the error faster. That is still worth something, because it frees your workers.

### Limits of circuit breakers

It does not make the service healthy, and it does not add capacity. If the problem is too many requests, you need the limits from the last lesson.

### Configuration Notes

**What counts as a failure?** Timeouts and `5xx` errors. *Not* `404` or "no permission": the service answered correctly, and the caller asked for the wrong thing.

**How do you come back?** Five good answers do not prove that the service can take 400 per second. So return in steps, for example 10%, 50% and then all, and watch the errors.

## Graceful degradation must protect invariants

Something is missing. What do you show? Ask one question first: **if we go on without it, can we break a promise about money, permission or stock?**

| Missing | Go on? | What the user sees |
|---|---|---|
| Recommendations | Yes | Popular concerts |
| Number of comments | Yes | No number. *Not* "0", which would be false |
| The live seat map | Partly | The last map, marked "may have changed". Choosing a seat waits for the real one |
| The system that owns the seats | **No** | "Sales are paused". Otherwise two people get one seat |
| The check of an administrator's rights | **No** | "Please try later" |
| The answer of the payment provider | **Unknown** | "We are checking your payment". Neither "paid" nor "failed" |

The last row is easy to get wrong. "Failed" is a *claim*, and the user will pay again.

### Fail-open and fail-closed

If a check does not answer, there are two ways. **Fail open** means going on without it. **Fail closed** means refusing.

It depends on the operation, not on the service. Suppose the service that counts requests per customer is down. For searching, fail open: a few extra searches do no harm. For guessing the code of a gift card, fail closed: the limit was the protection.

## Isolation and fallback checklist

- Which function must survive? Does it have its own workers and connections?
- Which errors open the breaker, and after how many calls?
- For each service that we call: what do we show without it?
- Which checks must refuse when they cannot be made?
- Does the user see that the result is not complete?
