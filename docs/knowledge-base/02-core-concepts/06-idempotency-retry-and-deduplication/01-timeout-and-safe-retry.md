# Timeout and Safe Retry

## Timeout does not equal failure

Ana presses "Pay 100". Her app waits three seconds and gets no answer. What happened? There are three possibilities, and from the outside they look the same:

| What happened | Was she charged? |
|---|---|
| The request never arrived | No |
| The server is still working | Not yet. Perhaps in a second |
| The server charged her, and the reply was lost | Yes |

So a timeout means "I do not know". Both simple reactions are wrong in one of the cases: "it failed, pay again" can charge her twice, and "it worked" can give the goods away for free.

### Example: The payment result is unknown

The way out is a number that the app chooses *before* the first attempt and repeats in every attempt:

| Step | App sends | Server |
|---|---|---|
| 1 | Pay 100, key `pay-123` | Charges 100, and saves "`pay-123`: success" in the same transaction |
| 2 | | The reply is lost |
| 3 | Pay 100, key `pay-123` again | Finds the key, does not charge, and answers "success" |

If the app had sent a new key in step 3, the server would have seen a second payment. The [next lesson](02-idempotent-api-and-external-side-effect.md) shows how the server does its part.

## When can you try again?

Ask three questions. Can the same request succeed later? Is it safe to repeat? Is there time left?

| Answer | Can it succeed later? | What to do |
|---|---|---|
| Could not connect, nothing was sent | Yes | Try again |
| `429`: too many requests | Yes, but later | Wait as long as `Retry-After` says |
| `500`, `502`, `503`, `504`, or a timeout | Perhaps. But the work may already be done | Try again only if repeating is safe. Otherwise ask for the status |
| `400`, `401`, `403`, `404` | Usually not | Correct the request. The same one fails again |
| `409`: somebody else changed the data | Not with the old data | Read the new state, then decide |
| The message cannot be read | No | Put it aside for a person |

The third row causes the most damage. A `500` *looks* like a failure, but the server may have saved the payment and crashed while it was writing the reply.

If you write a service yourself, do not answer every problem with `500`. The caller cannot see whether a retry makes sense.

## First set the end-to-end deadline

Ana's app gives up after three seconds. Everything behind it must be faster:

| Who waits | Gives up after |
|---|---:|
| App | 3,000 ms |
| Gateway | 2,500 ms |
| Payment service | 2,000 ms |
| Database call | 1,500 ms |

If it were the other way round, the database would still be working for somebody who has left.

The limits belong to *one* request, not to each attempt. If the payment service has 100 ms left, and a call normally takes 300 ms, do not start another attempt. Stop, and say that the result is not known.

Where do such numbers come from? Measure how long the service behind you usually takes. If a call usually takes 300 ms, a limit of 100 ms turns good calls into retries, and a limit of 30 seconds ties up your connections during a failure.

## Exponential Backoff with Jitter

A service fails for a moment, and 10,000 clients get an error. If all of them try again after exactly one second, they knock it down again.

Two measures help. Let the longest possible wait grow after each failure, and pick the real wait by chance. For retry $n$, starting at zero, there is an upper limit:

$$
B_n=\min(B_{max},\ B_0\times2^n)
$$

The real wait is a random time between 0 and $B_n$. With $B_0=200$ ms, the limits for the first three retries are 200, 400 and 800 ms, and the 10,000 clients no longer arrive together. $B_{max}$ is the highest limit.

If the server says `Retry-After: 5`, wait at least five seconds, or give up if there is not that much time.

## Attempt limits and retry budgets

Now look at the whole chain. App, gateway and payment service each try up to three times, and the database is down:

$$
3\times3\times3=27
$$

One press of a button becomes 27 calls to a database that is already in trouble. So **only one layer retries**, usually the one that knows whether it is safe.

Even then, retries add load exactly when there is too much of it. Set a budget for all requests together, for example: retries may add at most 5% to the normal traffic. With 1,000 requests/s that is 50 retries per second. A few lost replies fit in easily. If half of all requests fail, the budget is used up at once, and the service gets a chance to recover.

## When to hedge a read

A retry reacts to a failure. A [hedged read](../02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md) reacts to slowness: after, say, 30 ms without an answer, send the same read to a second replica and take the first acceptable answer.

Use it only for reads, count it against the same budget, and turn it off when the system is overloaded. Do not use it for payments.

## Safe retry checklist

- Is the result really a failure, or only unknown?
- Is it safe to repeat? What makes it safe?
- Is there time for another attempt?
- Which *one* layer retries, and how much extra load may it add?
- Do the waits grow, and are they random?
