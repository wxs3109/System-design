# Latency, Throughput and Tail Latency

A useful performance target specifies a user action, a measurement boundary and the load and failures under which it must hold. Near saturation, more arrivals can mean longer queues rather than more completed work.

## Performance decisions

Measure user latency and errors at peak load. Find where requests wait, then retest after each change.

## From an SLO to a bottleneck

```mermaid
flowchart TD
    T[Target and load] --> M[Measure saturation]
    M --> C{Constraint}
    C -->|Repeated work| A[Cache or batch]
    C -->|Capacity| B[Partition or scale]
    C -->|Bursts| D[Bound admission]
    A --> V[Retest the SLO]
    B --> V
    D --> V
    V --> M
```

First remove unnecessary work and reduce remote round trips. Check the cost of stale data, batch waits and recovery before expanding capacity. Retest with realistic data sizes, cache misses and dependency failures.

## Performance lessons

1. [Measuring Latency, Throughput and Utilization](01-metrics-definition-and-correct-measurement.md)
2. [Estimating Concurrency, Capacity and Bottlenecks from Load](02-from-load-contract-to-concurrency-capacity-and-bottleneck.md)
3. [Latency Budget, Deadline and Critical Path](03-latency-budget-deadline-and-critical-path.md)
4. [Tail Latency and Fan-Out](04-tail-latency-and-fan-out.md)
5. [Queueing, Backpressure and Overload Protection](05-queueing-backpressure-and-overload-protection.md)
6. [Performance Case Studies and Design Checklist](06-case-study-and-design-checklist.md)

## Related decisions

Use [back-of-the-envelope estimates](../../01-Back-of-the-Envelope/README.md) for workload size. Review [asynchronous processing](../05-synchronous-asynchronous-and-event-driven-architecture/README.md) for deferred work, [safe retries](../06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md) for unknown outcomes and [bulkheads and circuit breakers](../07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md) for isolation.

## Interview checklist

1. Which user action, load and latency target matter?
2. What are the read/write ratio, peak multiplier and hot keys?
3. Which stages consume the critical path budget?
4. Which resource saturates first and how much failure margin remains?
5. Which requests wait, degrade or get rejected under overload?
6. Which tests, traces and saturation metrics verify the design?
