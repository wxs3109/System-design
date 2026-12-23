# Synchronous, Asynchronous and Event-Driven Architecture

An asynchronous design changes what success means. What is durable at response time, what may finish later and who recovers it after failure?

## Choosing the boundary

```mermaid
flowchart TD
    A{Required for success?} -->|Yes| B[Keep synchronous]
    A -->|No| C{Worth deferring?}
    C -->|No| B
    C -->|Yes| D[Persist work]
    D --> E[Report acceptance]
    D --> F[Process and recover]
```

For a payment, confirm the charge before reporting payment success. A receipt, rewards and analytics can follow later. A pending request is not a completed charge.

## Asynchronous processing lessons

1. [When to Use Asynchronous Processing](01-when-to-asynchronously-determination-methods-and-counterexamples.md)
2. [How to Design Asynchronous Processing: Choosing a Message Model](02-how-to-asynchronously-message-model-and-selection.md)
3. [Reliable Delivery: Acceptance, Outbox and Idempotent Consumption](03-reliable-delivery-success-boundary-and-consistency.md)
4. [Runtime Correctness: Ordering, Backpressure, Retry and Observability](04-runtime-correctness-ordering-backpressure-retry-and-observability.md)
5. [Choosing Asynchronous Boundaries for Feeds, Payments and Media](05-case-deduction-how-does-the-asynchronous-boundary-fall-into-the-design.md)

## Design checklist

1. Which work can leave the [critical path](../02-latency-throughput-and-tail-latency/03-latency-budget-deadline-and-critical-path.md#serial-work-and-parallel-branches)? What delay can users tolerate?
2. What commits before acceptance, and how does the caller query progress or failure?
3. Is the message a command or an event? Which consumers need independent progress and which entities need ordered updates?
4. How do the outbox and [idempotent consumption](../06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md#use-an-inbox-for-incremental-updates) handle lost acknowledgments and redelivery?
5. Can workers drain a burst while handling new arrivals? What bounds queue size, oldest message age and retries?
6. Who handles dead letters, replay, reconciliation and [disaster recovery](../07-fault-tolerance-graceful-degradation-and-disaster-recovery/README.md)?
