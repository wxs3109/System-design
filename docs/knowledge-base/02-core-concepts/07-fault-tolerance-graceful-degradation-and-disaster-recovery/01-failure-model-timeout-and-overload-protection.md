# Failure Model, Timeout and Overload Protection

## Which failures must the service tolerate?

A shop sells concert tickets. It runs on three servers, so that one may fail. One evening, all three disappear at once. They stood in the same rack, and the switch of that rack broke.

**Copies help only against failures that do not hit all copies together.** So first write down what may fail, and then place the copies:

| What fails | What still works if you prepared for it |
|---|---|
| One process or one server | Other servers in another rack |
| A data center (an availability zone) | Servers in another zone |
| A whole region | A copy of the data in another region, and a way to start there |
| A service that you call | Your own service, without that one feature |
| **The data:** somebody deletes a table, or a bug writes wrong prices | Only an older copy. All live copies have the same mistake |
| **A release:** the new version crashes | The old version, if you released to a few servers first |

The last two rows are easy to forget. More servers do not help there, because every server runs the same bad code on the same bad data.

Copies also need *room*. The shop gets 900 requests/s at peak and now uses three zones. If one zone fails, the other two must carry everything: $900/2=450$ requests/s each. Zones that can handle only 300 each are enough on a normal day, and too small on the day that they were built for.

### Crash-stop and partial failure

A server that is simply gone is the easy case. These are harder:

| What you see | Why it is hard |
|---|---|
| The recommendation service answers in 5 s instead of 50 ms | It is not "down", so nobody switches it off, but everybody waits for it |
| A server does not answer | Is it dead, slow, or only cut off from *you*? A timeout cannot tell |
| Two servers both believe that they are the leader | Both sell the same seat |
| 2% of the prices are wrong | All health checks are green |

The rest of this topic goes through these cases: slowness first, then two leaders, then wrong data.

## Containing a dependency failure

Follow the first row. The shop has 200 workers. The home page gets 400 requests/s, and each one holds a worker for 200 ms, 50 ms of it waiting for recommendations. That needs $400\times0.2=80$ workers.

Now recommendations take 5 seconds. Each request holds its worker for 5.15 seconds. The home page alone wants about 2,060 workers. All 200 are taken within a second. Then nobody can buy a ticket either, although *buying does not use recommendations at all*.

One slow extra feature has stopped the whole shop. These measures cut the chain, one after another:

| Measure | What it does here |
|---|---|
| **Timeout** | Nobody waits 5 s for a recommendation |
| **Separate workers** | The home page cannot take the workers for buying |
| **Few or no retries** | A slow service does not get twice the calls |
| **Circuit breaker** | After many failures, stop asking for a while |
| **Fallback** | Show popular concerts instead |

This lesson covers the timeout and what to do when there is too much work. The [next lesson](02-bulkhead-circuit-breaker-and-graceful-degradation.md) covers the others.

## How timeouts bound resource use

Give recommendations 100 ms at most. The rest of the page takes 150 ms, so a request holds its worker for 250 ms at worst. That is $400\times0.25=100$ workers, and 200 are enough again.

So a timeout is not only about the user's patience. **It decides how many workers a broken service can take from you.**

- **Too long:** 5 seconds protects nothing here.
- **Too short:** if 5% of the healthy answers need more than 60 ms, a limit of 60 ms throws away 5% of the good answers every day.

Look at the measured times, then calculate the workers, and choose a value between the two. How to divide the time over several layers is in [Safe retries](../06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md#first-set-the-end-to-end-deadline).

## Overload Protection: Bounded Queue and Load Shedding

Now everything is healthy, but a famous band starts its sale. The shop can handle 500 requests/s, and 600 arrive.

With an unlimited queue, 100 more requests wait every second:

| After | Waiting | A new request waits |
|---:|---:|---:|
| 10 s | 1,000 | 2 s |
| 60 s | 6,000 | 12 s |
| 5 min | 30,000 | 60 s |

Users leave after about 3 seconds. After one minute, the shop works at full speed *for people who have already gone*. 500 answers per second, and almost nobody sees one.

So limit the queue. If a request may wait 1 second at most, the queue holds 500. Whatever comes on top gets an immediate "busy, try again later". Now about 500 people per second get a good answer and 100 get a quick refusal. That is much better than 600 bad ones.

Refuse *early*, before the request has used the database. And keep some room for what must always work, such as the messages from the payment provider.

### Load shedding versus rate limiting

Both refuse requests, but for different reasons:

- **Rate limiting** asks: has *this customer* had too much? The answer is `429`, even if the servers are idle.
- **Load shedding** asks: is *the system* full? The answer is `503`, and the least important requests are refused first.

One thing you must not throw away: work that you have already accepted. If you answered "your order is saved", it has to stay saved.

## Failure containment checklist

- Which failures do we prepare for? Could one of them hit all copies?
- If one zone is gone, can the others carry the peak?
- For each service that we call: what is the timeout, and how many workers can it hold?
- Which queue has no limit?
- Who is refused first when we are full?
