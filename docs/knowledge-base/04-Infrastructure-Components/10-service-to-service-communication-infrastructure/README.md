# Service-to-Service Communication

A customer of an online shop clicks "buy". The order service must ask two others: "is it in stock?" and "take the money". In one program, this would be a simple function call. Now it goes through the network. It can be slow, it can fail, and sometimes you do not know what happened.

## First agree on the call

Before you choose a product, write down what the call promises:

| Question | For "take the money" |
|---|---|
| What goes in? | Order number, amount, currency |
| What comes out? | `paid`, or `refused` with a reason |
| How long do I wait? | 2 seconds |
| What if no answer comes? | **I do not know if it was paid.** Ask again with the same order number |
| May I send it twice? | Yes, the order number makes it safe |

The fourth line is the one that people forget. "No answer" does not mean "not paid".

### HTTP with JSON, or gRPC?

Two ways are common:

| | HTTP with JSON | gRPC |
|---|---|---|
| Looks like | Text that you can read | Small binary data, which needs a tool to read |
| The form of the data | You agree on it, often in a document | It is in a file, and code is made from it |
| Good for | Browsers, other companies | Many calls between your own services |

So "JSON to the outside, gRPC inside" is a common answer. But JSON inside is fine, too. It is seldom the reason why a system is slow.

With both, old and new versions run at the same time. So only *add* fields, and never change the meaning of an old one, as with [tables](../../03-data-and-storage/09-schema-evolution-and-data-life-cycle/README.md).

## A connection pool is also a capacity boundary

To open a new connection for every call costs time. So a service keeps some open and uses them again. This is a **connection pool**.

How many? A call to the stock service takes 20 ms, and here a connection does one call at a time. So it can do 1,000 ÷ 20 = 50 calls per second. One order machine needs 400 calls per second, so it needs 400 ÷ 50 = 8 connections. Take some more for bad moments, for example 12.

**Why not 200?** Because a pool also protects the other side. There are 30 order machines:

| Pool | All machines together | The stock service can do 500 at once |
|---:|---:|---|
| 12 | 360 | Fine |
| 200 | 6,000 | If it gets slow, it is flooded and stops |

And one day the stock service *is* slow. A call takes 200 ms instead of 20. Now 12 connections can do only 60 calls per second, and 400 are needed. The others wait for a free connection. If they wait without a limit, all the threads of the order service wait as well, and soon it cannot even show the start page.

So a call also needs a limit for the *waiting*: "if no connection is free in 50 ms, give up". Then show the product without the stock number. More about this is in [bulkheads and circuit breakers](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md).

### One limit for the whole chain

The customer waits at most 2 seconds. The order service has used 0.5 seconds and now calls the payment. It should say: "you have 1.5 seconds". If each service allowed itself 2 new seconds, the last one would still be working long after the customer has left. This is a [deadline](../../02-core-concepts/02-latency-throughput-and-tail-latency/03-latency-budget-deadline-and-critical-path.md).

## Where proxies and service meshes fit

The shop now has 60 services in four programming languages. Each needs the same things for its calls: encryption, a time limit, a second try, numbers for the dashboard. Writing this four times, and changing it in 60 services, is a lot of work.

So put a small helper program next to each service, a **proxy**. The service talks only to its own proxy, and the proxies talk to each other:

```mermaid
flowchart LR
  A[Order service] --> P1[Proxy]
  P1 -->|encrypted| P2[Proxy]
  P2 --> B[Payment service]
  M[Central settings] -.-> P1
  M -.-> P2
```

All the proxies together, with one place for their settings, are a **service mesh**. Istio and Linkerd are examples.

| A mesh can do | A mesh cannot know |
|---|---|
| Encrypt every call, and prove which *service* is calling | Whether this *user* may see the order |
| Send 5% of the calls to a new version | Whether the new version gives right answers |
| Try again after a failure | Whether trying again takes the money twice |

It is not free. With 60 services on 5 machines each, you have 300 more programs that need memory and updates. And one wrong setting reaches all of them.

**So when do you need it?** With five services in one language, a shared library is enough. Think of a mesh when there are many services, several languages, and a rule such as "every call must be encrypted".

### Do not try again in three places

The library tries 3 times, the proxy tries 3 times for each of these, and the gateway does the same. One click becomes 3 × 3 × 3 = 27 calls, just when the payment service has a bad day. Choose **one** place that tries again.
