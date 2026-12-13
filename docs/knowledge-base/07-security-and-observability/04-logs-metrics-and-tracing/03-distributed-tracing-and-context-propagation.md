# Distributed Tracing and Context Propagation

## 1. What problem this solves

A single user request may touch a gateway, ten services, three databases, a cache and a queue. When it is slow or fails, per-service metrics show that "several things look a bit slow". A **trace** reconstructs the causal tree of that one request with timings, answering: where did the time go, which call failed first, and what was on the critical path?

## 2. Model

- **Trace**: all work for one logical operation, identified by a 16-byte `trace_id`.
- **Span**: one unit of work (an inbound request, an outbound call, a DB query) with `span_id`, `parent_span_id`, start/end time, status, attributes and events.
- **Span kind**: `SERVER`, `CLIENT`, `PRODUCER`, `CONSUMER`, `INTERNAL`.
- **Span links**: relate spans across traces (e.g. a batch consumer processing messages from many traces).

```mermaid
gantt
  dateFormat x
  axisFormat %L ms
  section gateway
  GET /checkout           :0, 420
  section orders
  POST /orders            :10, 400
  SELECT cart (db)        :20, 60
  section pricing
  GET /price              :65, 120
  section payments
  POST /charge            :130, 390
  call psp-a              :140, 380
```

Reading this trace: the PSP call is the critical path (240 ms of 420 ms); pricing and cart are minor. Optimizing the database would not help.

## 3. Context propagation

Trace context must cross every process boundary. The standard is **W3C Trace Context** (W3C Recommendation):

```text
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
             ver-trace-id(16 bytes)-------------parent-id(8 bytes)-flags(sampled)
tracestate:  vendor-specific key=value list
```

**W3C Baggage** carries application key-values (`tenant.id=t-7, feature.flag=new-checkout`) to downstream services, which can add them to their own telemetry. Baggage is sent on every hop: keep it small, never put secrets or PII in it, and strip it at the trust boundary for inbound external requests (clients can forge it).

### Across protocols

| Boundary | How |
|---|---|
| HTTP / gRPC | `traceparent` header / metadata, injected by instrumentation |
| Message queue / stream | `traceparent` in message headers/attributes; consumer starts a `CONSUMER` span with the producer as parent or link |
| Batch processing | Consumer span with **links** to each message's context (one span cannot have many parents) |
| Scheduled jobs | New trace per run; link to the scheduling trace if any |
| Database | Optional SQL comment (`/*traceparent='...'*/`, sqlcommenter) to correlate slow-query logs |
| Workflow engines | Persist context with workflow state so resumed steps continue the trace or link to it |

Propagation breaks silently: one hand-written HTTP client or a thread pool that does not carry context splits the trace. Use auto-instrumentation and context-aware executors, and test that a request through the full path yields one connected trace.

Async causality has a subtlety: a message consumed hours later should usually be a **new trace linked** to the producer, not a child that makes the original trace last hours. See also [Message idempotency, deduplication and out-of-order](../../02-core-concepts/06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md) for why redelivered messages produce multiple consumer spans for one producer span.

## 4. OpenTelemetry

OpenTelemetry (CNCF) is the vendor-neutral standard for traces, metrics and logs (profiles in development):

- **API + SDK** per language; **auto-instrumentation** for common frameworks and clients.
- **OTLP** wire protocol to send telemetry.
- **Semantic conventions** for attribute names (HTTP, database, messaging, RPC, cloud, Kubernetes, GenAI).
- **Collector**: receives, processes (batch, filter, redact, sample, enrich) and exports to any backend.

Instrument with OpenTelemetry and keep the backend swappable; vendor lock-in then lives only in dashboards and queries.

## 5. Sampling

Tracing every request in a high-volume system is costly. Options:

| Strategy | Decision point | Pros | Cons |
|---|---|---|---|
| Head-based probabilistic | At root span; `sampled` flag propagated | Cheap, consistent across services | Misses rare errors and slow outliers |
| Parent-based | Follow upstream decision | Complete traces | Inherits upstream mistakes |
| Rate-limited / per-route | Fixed traces per second per route | Rare routes still covered | More configuration |
| **Tail-based** | After trace completes, in collector | Keep all errors and slow traces, sample the boring ones | Collector must buffer all spans of a trace (route by `trace_id`), memory cost, decision delay |

Common production setup: head sample a modest percentage, always record errors at the SDK when possible, and run tail-based sampling in a collector tier with policies like "keep 100% errors, 100% > p99 latency, 100% for tenants under investigation, 1% of the rest". Record the sampling rate so counts can be re-weighted.

## 6. What to put in spans

- Standard attributes via semantic conventions (`http.route`, `db.system`, `messaging.destination.name`).
- Business context: `tenant.id`, tier, feature flags, cache hit/miss, retry attempt number.
- Status: set `ERROR` with `error.type`; record exceptions as span events.
- **Not**: request bodies, SQL with literal values (use parameterized forms), secrets, PII.

## 7. Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| Broken propagation (custom client, async executor) | Fragmented traces | Auto-instrumentation, propagation tests |
| Head sampling at 1% | The failing request is never traced | Tail sampling, error-biased sampling |
| Exporting synchronously | Tracing backend outage slows app | Batch async export, bounded queue, drop on overflow |
| Untrusted inbound `traceparent` / baggage | Attackers force sampling (cost) or inject data | Restart or validate context at the edge |
| Span explosion (span per loop iteration) | Cost, unreadable traces | Span per boundary; events for inner steps |
| Clock skew | Child appears before parent | Trust structure; skew adjustment in backend |

[Previous section: Structured Logs, Correlation and Sampling](02-structured-logs-correlation-and-sampling.md) · [Return to the entrance of this chapter](README.md) · [Next section: Telemetry Pipeline, Case Study and Checklist](04-telemetry-pipeline-case-study-and-checklist.md)
