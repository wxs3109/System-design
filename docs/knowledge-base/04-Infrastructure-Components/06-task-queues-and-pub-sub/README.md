# Task Queues and Pub/Sub

A task queue sends each delivery attempt to one of several competing workers. If a worker is still running when its lease expires, another worker may receive the same task and both may run. Make the business effect idempotent. Publish/subscribe solves a different problem: each independent subscription gets its own copy of the event.

## Choose a Model Before a Product

| Requirement | Preferred model | Key meaning |
|---|---|---|
| Any worker in the pool can handle a job | Queue | Workers compete for deliveries; the same job may be delivered again |
| Search, notifications, and analytics must separately process the same event | Topic + subscription | Each subscription retains its own consumption progress |
| A consumer must later reread from an old position | Event stream | Requires addressable progress and longer retention; see [Event Streaming Platforms](../07-event-streaming-platforms/README.md) |
| A process must persist state across multiple steps, wait for hours, or require human confirmation | Workflow | Requires durable process state; see [Workflow and Long-Running Task Platforms](../08-workflow-and-long-running-task-platforms/README.md) |

Do not default to a topic merely because work is asynchronous. If there is only one kind of background processing, a queue is usually more direct. Independent subscriptions are needed when multiple business consumers must each see the same event.

## Position in the System

```mermaid
flowchart TD
  subgraph Task
    P[Producer] --> Q[Queue] --> W[Worker Pool]
  end
  subgraph Broadcast
    Pub[Publisher] --> T[Topic]
    T --> SA[Subscription A] --> CA[Consumer A]
    T --> SB[Subscription B] --> CB[Consumer B]
  end
```

The broker sits between producers and consumers and handles buffering, routing, delivery, and consumption progress. Whether the business database has committed and whether a consumer's external side effects have completed remain outside the broker contract. Combining a database, outbox, and broker belongs in [Reliable Event-Publishing Flows](../../05-general-design-patterns/03-reliable-event-publishing-path/README.md).

## Input, Output, and Success Semantics

A message usually contains at least:

- message_id: message identity for tracing and deduplication;
- event_type or task_type: selects the processing logic;
- schema_version: defines how to interpret the payload;
- occurred_at: when the business fact occurred, not the delivery time;
- tenant_id and correlation_id: isolation and tracing context;
- payload: the minimum data required to complete the task, or a reference to authoritative data.

Three kinds of “success” must not be conflated:

1. The broker accepts a message: the message enters the durability scope promised by the product.
2. The broker delivers a message: a consumer has received it but may not have finished.
3. The consumer acknowledges a message: the broker can end this delivery attempt; this does not automatically prove that business side effects are correct.

A send timeout has an **unknown outcome**: the broker may not have received the message, or it may have accepted it and lost the response. [Idempotency and Safe Retries](../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md) defines whether the producer retries and how it avoids duplicating business work.

## Delivery guarantees, ordering and recovery

Consider a worker that commits a result and disconnects before acknowledging the message. Whether the job runs again depends on delivery policy. Whether that matters depends on the business effect.

### Delivery

- **At-most-once:** a message may be lost, but the broker does not redeliver it; suitable for advisory work that may be omitted.
- **At-least-once:** a failure or acknowledgment timeout causes redelivery, so the business must tolerate duplicates; this is a common default.
- **Exactly-once:** always ask for the scope. Deduplication inside the broker does not mean that external side effects such as database writes and email sends occur only once.

### Ordering

Products commonly guarantee order “within the same session, message group, or partition key,” not globally across the entire queue or topic. A broader ordering scope usually reduces possible parallelism. If the business requires ordering only within one order, use order_id as the ordering key instead of requesting global order for all orders.

### Acknowledgment and redelivery

In a pull model, the consumer typically acknowledges explicitly, and the queue redelivers after a visibility timeout or lock expires. In a push model, the consumer's HTTP response usually determines success. In either model, define:

- whether acknowledgment occurs before or after the business commit;
- whether the consumer can renew the lease if processing times out;
- whether the maximum delivery count applies per message, subscription, or queue;
- who repairs, replays, and validates messages moved to a dead-letter queue (DLQ) after repeated delivery failures.

## Queue configuration and backlog management

| Configuration | If too small | If too large |
|---|---|---|
| Message retention | Messages expire during a long failure | Storage cost rises and old messages become harder to govern |
| Visibility/lock timeout | Normal work is redelivered concurrently before it finishes | A crashed worker's task takes too long to retry |
| Batch size | High call overhead and low throughput | One failure affects more work; processing latency and memory rise |
| Maximum delivery count | Brief failures send messages to the DLQ | Poison messages repeatedly consume capacity |
| Prefetch/in-flight | Workers are underutilized | One worker hoards tasks and load becomes uneven |
| Message size | More external reads are required | Network and broker cost increase |

Large files usually go in object storage, and the message carries only an object ID, version, and checksum. This prevents the broker from becoming storage for media or export files.

### Capacity and backlog

Before selecting a product, estimate at least the peak send rate, average message size, number of subscriptions, per-instance consumer processing rate, allowed backlog duration, and burst duration.

If production rate remains above aggregate consumption rate, the backlog necessarily grows. Scaling consumers helps only if the downstream database, third-party APIs, and ordering scope also allow parallelism. State explicitly whether the backlog absorbs a short peak or the system cannot sustainably process its average traffic.

Key observations include:

- oldest message age, not merely message count;
- enqueue, delivery, acknowledgment, and redelivery rates;
- active/in-flight count;
- DLQ growth and primary failure types;
- independent backlog for every subscription.

## Per-host queues and duplicate checks

Some queues hold work aimed at servers you do not own. Suppose a university runs a link checker: it starts from the home page, requests every linked address, and reports broken links. It finds links on many hosts, such as `library.uni.example` and `physics.uni.example`. One shared queue can flood a small host, and the same address is found again and again.

### One queue per host

A page on the library site may add 300 library addresses in a row. If 50 workers take jobs from one shared queue, all 50 may hit the library at once. Using fewer workers would slow every other host too.

Keep two structures instead:

- **a queue of addresses for each host**;
- **a ready list of hosts, ordered by next-allowed time**. A min-heap or an ordered set returns the earliest host quickly.

A worker takes the earliest host whose time has come, requests one address, and puts the host back with a new time. Here the rule is "wait 2 s after each response", and each request takes 0.5 s. One worker has three library addresses and two physics addresses:

| Start | Request | Finish | Host may be contacted again at |
|---|---|---|---|
| 0.0 s | library 1 | 0.5 s | 2.5 s |
| 0.5 s | physics 1 | 1.0 s | 3.0 s |
| 2.5 s | library 2 | 3.0 s | 5.0 s |
| 3.0 s | physics 2 | 3.5 s | Host queue is empty |
| 5.0 s | library 3 | 5.5 s | Host queue is empty |

Between 1.0 s and 2.5 s no host is ready, so the worker waits. More hosts would fill that gap. More workers cannot speed up one host: 10,000 library addresses need about 10,000 × 2.5 s = 25,000 s, or 7 hours.

If a host answers 429 or 503, move only that host's time further into the future, and wait at least as long as its `Retry-After` header asks. Other hosts continue normally.

### Lease the host, not only the address

Two workers must not take the same host together. Taking a host removes it from the ready list in one atomic step and gives the worker a [lease](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md#leases-and-renewal). When the request ends, the host goes back with its new time. If the worker crashes, the lease expires and the host and its unfinished address become available again. The address may then be requested twice, which is harmless here.

With several scheduler machines, choose the machine by a hash of the host name. All timing for one host then stays in one place.

A new host also needs a DNS lookup, which can be slower than the download itself. Cache the answers for as long as their TTL allows, and look up hosts that are about to be visited in advance, so that workers do not wait.

### Follow `robots.txt`

A site can publish rules for automated clients at `/robots.txt`. The rules apply to one origin: scheme, host and port. They ask for polite behaviour; they are not access control.

Fetch the file before the first page, cache it, and refresh it at least daily. A 404 means that no rules were published. If the server fails or cannot be reached, do not assume permission: pause that origin and try again later. Some sites add `Crawl-delay`. It is not part of the standard, but you can respect it by using the longer of the two waits.

### Normalise, then check for duplicates

Before comparing addresses, resolve relative links, lowercase the scheme and host, and remove the default port and the fragment:

```text
HTTPS://Library.Uni.example:443/Hours?week=2#friday
https://library.uni.example/Hours?week=2
```

Keep the case of the path and the order of query parameters, because they may select a different page.

Then insert the address into a "seen" set only if it is absent, in one atomic step, and queue it only if the insert succeeded. With a separate check and insert, two workers could both queue it.

### Bloom filter: a smaller, imperfect set

A Bloom filter stores bits instead of addresses. Several hash functions turn an address into bit positions. Adding an address sets its bits to 1. Take 10 bits and two hash functions:

- Add A: set bits 2 and 7. Add B: set bits 4 and 7.
- Check C at bits 2 and 5: bit 5 is 0, so C was **definitely not** added.
- Check D at bits 2 and 4: both are 1, so the answer is **maybe**.

D is a false positive: a new page would be wrongly skipped. The filter never says "no" to an address that was added. A standard filter cannot delete entries, and errors increase as it fills.

About 10 bits per address, with seven hash functions, give about 1% false positives. For 5 million addresses that is 50 million bits, or 6.25 MB. If the addresses average 80 bytes, the text alone is 400 MB.

Here 400 MB fits in one database, so an exact set is better: it skips nothing. Consider a filter when exact lookups become the bottleneck. You can still confirm each "maybe" in the exact store.

### Same content and endless links

Different addresses can return the same page. Hash each downloaded body and compare it with stored hashes, so equal content is stored and processed once. Even a changed date gives a different hash, so this finds exact copies only.

Some sites create links without end, such as a calendar with a "next month" link on every page. Set a maximum link depth, address length and number of pages per host, and report when a limit is reached.

These structures are unnecessary when all jobs go to your own service. There, one queue and a limit on concurrent workers are usually enough.

## Delivery failures, overload and replay

| Scenario | What a caller or consumer observes | What the design must verify |
|---|---|---|
| Broker unavailable or throttling | Send failure, timeout, or throttling | Whether the local request may fail; whether a recoverable publication path exists |
| Worker crashes before acknowledgment | Message is redelivered later | Whether side effects may already have occurred |
| Worker crashes after acknowledgment | Broker considers work complete | Whether acknowledgment happened too early |
| Visibility timeout too short | Multiple workers concurrently process the same message | Whether to renew it; whether concurrent duplicates are safe |
| Poison message | Repeated failure, an ordering group blocked, or the message moved to the DLQ | Ownership of isolation, repair, replay, and validation |
| Consumers fall behind | Message age and backlog grow | Whether retention covers the recovery time |
| One subscription fails | That subscription accumulates backlog while others usually continue | Whether the product truly isolates subscription capacity and quotas |

A DLQ isolates messages that exhaust the delivery policy. It does not repair them. Without alerts, repair tools, controlled replay, and business reconciliation, moving a message into the DLQ merely hides the failure.

## Choosing a broker and planning safe replay

| Product form | Typical products | Better suited for | Verify during selection |
|---|---|---|---|
| Managed simple queue | Amazon SQS | Large-scale background tasks with low operational burden | Standard/FIFO differences, visibility, message size, and quotas |
| Enterprise message broker | Azure Service Bus, RabbitMQ | Rich queue/topic, routing, session, and DLQ semantics | Ordering scope, locks, routing rules, and cluster operations |
| Managed publish/subscribe | Google Cloud Pub/Sub, Azure Service Bus Topic | Event distribution to multiple subscribers | Push/pull, subscription retention, flow control, and redelivery |

A product name does not replace its contract. FIFO behavior, transactional sending, deduplication windows, and ordering guarantees all have specific conditions. Use the official contract for the selected SKU, region, and configuration.

### Application responsibilities

- Define the message schema, compatibility policy, and business success semantics.
- Design correct behavior for duplicate, out-of-order, and late messages.
- Protect downstream systems so unbounded consumer concurrency cannot overwhelm a database or third-party service.
- Handle unknown send outcomes, partial consumer success, and poison messages.
- Establish DLQ handling, replay, reconciliation, and audit processes.
- Avoid unnecessary sensitive data in messages, and define retention and deletion requirements.

For the principles, see [Synchronous, Asynchronous, and Event-Driven Systems](../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/README.md) and [Idempotency, Retries, and Deduplication](../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md). For a worked example, see [publishing a post and updating a feed](../../05-general-design-patterns/03-reliable-event-publishing-path/README.md#what-each-success-means).

## Interview Checklist

1. Do consumers compete for work, or must every subscription receive it?
2. When the API returns success, has the message merely been accepted or has the business work completed?
3. What is the exact scope of delivery, ordering, and deduplication guarantees?
4. What happens after a worker crashes or processing times out?
5. How long does the backlog last at peak, and does retention cover recovery?
6. Who handles the DLQ, and how is replay performed safely and its result proven correct?
7. For jobs aimed at outside hosts, what limits each host, and what does a false duplicate cost?
