# Telemetry Pipeline, Case Study and Checklist

## 1. The pipeline

```mermaid
flowchart LR
  subgraph Node
    APP[App + OTel SDK] -- OTLP --> AG[Collector agent<br/>batch, resource attrs]
  end
  AG --> GWC[Collector gateway tier<br/>redact, tail sample,<br/>cardinality limits, routing]
  GWC --> M[(Metrics TSDB)]
  GWC --> T[(Trace store)]
  GWC --> L[(Log store hot)]
  L --> COLD[(Object storage cold)]
  GWC --> SIEM[(Security / SIEM)]
  M --> AL[Alerting]
  M & T & L --> UI[Dashboards / explore]
```

Design points:

- **Telemetry must never take down the app**: async export, bounded memory queues, drop with counters (`otelcol_exporter_send_failed_*`, SDK dropped-span metrics).
- **Agent + gateway tiers**: the agent is cheap and local; the gateway centralizes policy (redaction, sampling, routing) so changes do not need app redeploys. Tail sampling requires all spans of a trace on one gateway instance — load balance by `trace_id`.
- **Back-pressure from backend** is absorbed by the gateway's queue (persistent queue on disk for important streams), not by the apps.
- **Self-monitoring**: the observability stack has its own SLOs and alerting through an **independent path** — if your alerting depends on the system that is failing, you go blind exactly when needed. Use an external probe and a dead man's switch (an always-firing heartbeat alert whose absence pages).
- **Multi-region**: keep telemetry in-region (residency, egress cost), with a global query layer.
- **Change events** (deploys, flag flips, config pushes, scaling) are ingested as annotations — "what changed?" is the first diagnostic question.

## 2. Diagnosis workflow

```mermaid
flowchart TB
  A[Symptom alert: checkout SLO burn] --> B[Dashboard: RED by region / version / route]
  B --> C{Correlates with a change?}
  C -- yes --> R[Roll back / disable flag]
  C -- no --> D[Exemplar or trace search:<br/>slow / failed checkout traces]
  D --> E[Critical path: which span?]
  E --> F[USE metrics of that dependency]
  E --> G[Logs filtered by trace_id]
  F & G --> H[Hypothesis -> mitigation -> verify via SLI]
```

The pattern: **metrics to detect and scope, traces to locate, logs and profiles to explain**, and the SLI again to verify recovery. Incident handling itself is in [Incident Response, Runbooks and Mitigation](../06-alerting-and-incident-response/02-on-call-incident-response-and-runbooks.md).

## 3. Case: observability for an e-commerce checkout

Context: ~20 services, 5k checkout requests/s peak, Kafka between order and fulfilment, third-party payment provider. See [E-commerce order system](../../06-case-design/02-specific-application-system/14-ecommerce-order-system/README.md).

| Concern | Decision |
|---|---|
| Instrumentation | OpenTelemetry SDK + auto-instrumentation in all services; shared semantic attribute list incl. `tenant.tier`, `checkout.step`, `payment.provider` |
| Propagation | W3C `traceparent` over HTTP/gRPC and Kafka headers; fulfilment consumer creates new trace with link to producer span |
| Metrics | RED per route; histograms (exponential); USE for DB pools, Kafka consumer lag + oldest message age; business: orders/min, payment success rate per provider |
| Logs | JSON, OTel log bridge adds trace IDs; INFO for lifecycle events, rate-limited ERROR; PII allowlist; 14 days hot, 90 days cold |
| Traces | Head 10% + tail policy: 100% errors, 100% > 1 s, 100% for tenants flagged for debug; 7 days |
| Exemplars | Enabled on duration histograms for metric → trace jumps |
| Cost | Per-team telemetry cost dashboard; cardinality limit 50k series per service |
| Diagnosis drill | Monthly game day: inject PSP latency, check that alert, dashboard, trace and logs find it within 10 min |

Example finding the design enables: payment success rate for `psp-a` drops 3% in `eu-west` only on Android version 8.4 → metric slice → traces show retries due to a new request signing header → logs show `401 invalid_signature` → rollback of client signing change.

## 4. Common mistakes

| Presentation | Missing question | Should be added |
|---|---|---|
| "We log everything" | Can you find it, and what does it cost? | Structured schema, sampling, retention tiers |
| "Average latency is 80 ms" | What about p99 and per route? | Histograms, percentiles |
| "We have tracing" | Does it cross the queue? Are errors sampled? | Propagation tests, tail sampling |
| "user_id label on metrics" | Cardinality | Logs/traces/wide events for high cardinality |
| "Monitoring is in the same cluster" | Who watches the watcher? | Independent alert path, dead man's switch |
| "Logs show the request body for debugging" | PII and secrets | Allowlist + redaction |

## 5. Design checklist

- [ ] Questions per journey defined; each mapped to a signal.
- [ ] RED for every service/route, USE for every resource/pool/queue, business KPIs for key journeys.
- [ ] Histograms for latency; bounded label sets; cardinality limits enforced.
- [ ] Structured logs with semantic conventions, `trace_id`/`span_id`, consistent severities.
- [ ] W3C Trace Context across HTTP, RPC, queues, workflows; propagation tested end-to-end.
- [ ] Sampling: head + tail with error/slow retention; sampling rate recorded.
- [ ] Redaction in SDK and collector; no secrets/PII in logs, spans or baggage.
- [ ] Non-blocking export; telemetry drop metrics monitored.
- [ ] Retention and cost per signal; owners and budgets.
- [ ] Independent monitoring of the monitoring stack; deploys and flags annotated.

## 6. Review questions

- A customer reports one failed order from yesterday with an order ID. Walk through how you find the cause.
- Your log backend is down. What happens to the application?
- A new service is added that uses a custom HTTP client. How would you notice broken traces?
- Which three dashboards would the on-call open first, and what does each answer?
- What is your monthly telemetry cost per 1k requests, and what is the biggest line item?

[Previous section: Distributed Tracing and Context Propagation](03-distributed-tracing-and-context-propagation.md) · [Return to the entrance of this chapter](README.md)
