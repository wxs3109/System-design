# Resilient Synchronous Calls

You open a train app and want to see the next trains from your station. To make this one page, the app's server asks three services:

- the **timetable**: which trains are there?
- the **delays**: are they late?
- the **seats**: how full are they?

You are standing on the platform, so the page should be there in 800 ms. But three services means three chances that one of them is slow or broken.

## Deadlines and per-attempt timeouts

First ask: what does the page really need? Without the timetable, there is no page. Without the delays, the page is still useful. The seats are only nice to have.

Now share out the time. The server needs 100 ms before the calls and 50 ms after them. So 650 ms are left. It asks all three at the same time:

| Service | Normally takes | Wait at most | If no answer comes |
|---|---:|---:|---|
| Timetable | 80 ms | 650 ms | Show an error |
| Delays | 120 ms | 400 ms | "Delays: not known" |
| Seats | 100 ms | 300 ms | Leave it out |

On a normal day, the calls take 120 ms together, because they run side by side. On a bad day, the page takes at most 100 + 650 + 50 = 800 ms.

### Is there time for a second try?

One of the timetable servers hangs. If the app waits the full 650 ms for it, the page is lost. So it waits only 300 ms and then asks *another* timetable server. There are still 350 ms left, and a normal answer takes 80.

A second try is a good idea only if

- there is **enough time** left,
- the call can be **done twice** without harm. Reading a timetable can. Buying a ticket cannot, unless it has [a number](../../02-core-concepts/06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md),
- the service is not **overloaded**. Then more calls make it worse.

## Circuit breakers, isolation and admission control

The seats service breaks. It takes every call and never answers. The page still comes, because the server waits only 300 ms and then leaves the seats out. So everything is fine?

Not quite. The server makes 1,000 pages per second. Normally, 1,000 × 0.1 = 100 calls to the seats service are open at any moment. Now it is 1,000 × 0.3 = 300. They hold connections and memory, and all of this for a service that does not answer. There are two protections.

**A limit for each service.** At most 150 calls to the seats service may be open at the same time. Number 151 gets "not known" at once. So this service cannot take the connections away from the timetable. This is a [bulkhead](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md).

**Stop asking.** If half of the last 100 calls failed, do not ask at all for 30 seconds. Then let a few calls through as a test. If they work, go back to normal. This is a **circuit breaker**. The page gets faster, and the seats service has time to recover.

### Too many people

In a storm, all trains are late, and everybody opens the app. Now the services are fine, but there are 1,500 requests per second, and the servers can do only 1,000. A circuit breaker does not help here.

If the servers take all 1,500, all of them get slow, and hardly anybody gets a page in time. So **say no early**: serve 1,000, and tell the others at once "please try again in a minute". First say no to what matters least, such as apps that refresh by themselves in the background. This is called **admission control** or load shedding.

## Fallback without changing business meaning

Something is missing, and you want to show something else instead. This is a **fallback**. It is helpful, as long as it does not say anything wrong:

| Missing | A good fallback | A bad one |
|---|---|---|
| Seats | Leave it out | "Many free seats" |
| Delays | "Not known at the moment" | "On time" |
| Timetable | This morning's timetable, with a note "as of 06:00" | The same, without the note |
| The answer to "buy a ticket" | "We are checking your purchase" | "It failed, please buy again" |

Look at the line with the delays. No answer from the service does *not* mean that there is no delay. If the app writes "on time", people miss their connection.

**A gap is honest. A guess that looks like a fact is not.**

One more thing. A page without delays still counts as a success, with the code `200 OK`. In your charts, everything looks fine. So count how often a page had something missing, or you will not notice for days.
