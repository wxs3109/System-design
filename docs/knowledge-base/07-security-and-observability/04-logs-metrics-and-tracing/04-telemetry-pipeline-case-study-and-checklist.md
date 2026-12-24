# Telemetry Pipeline, Case Study and Checklist

## 1. The pipeline

```mermaid
flowchart TB
  subgraph Node
    APP["App + OTel SDK"] -- OTLP --> AG["Collector agent<br/>batch, resource attrs"]
  end
  AG --> GWC["Collector gateway tier<br/>redact, tail sample,<br/>cardinality limits, routing"]
  GWC --> M[(Metrics TSDB)]
  GWC --> T[(Trace store)]
  GWC --> L[(Log store hot)]
  L --> COLD[(Object storage cold)]
  GWC --> SIEM[("Security / SIEM")]
  M --> AL[Alerting]
  M & T & L --> UI["Dashboards / explore"]
```

Design points:

- **Telemetry must never take down the app**: async export, bounded memory queues, drop with counters (`otelcol_exporter_send_failed_*`, SDK dropped-span metrics).
- **Agent + gateway tiers**: the agent is cheap and local; the gateway centralizes policy (redaction, sampling, routing) so changes do not need app redeploys. Tail sampling requires all spans of a trace on one gateway instance — load balance by `trace_id`.
- **Back-pressure from backend** is absorbed by the gateway's queue (persistent queue on disk for important streams), not by the apps.
- **Self-monitoring**: the observability stack has its own SLOs and alerting through an **independent path** — if your alerting depends on the system that is failing, you go blind exactly when needed. Use an external probe and a dead man's switch (an always-firing heartbeat alert whose absence pages).
- **Multi-region**: keep telemetry in-region (residency, egress cost), with a global query layer.
- **Change events** (deploys, flag flips, config pushes, scaling) are ingested as annotations — "what changed?" is the first diagnostic question.

## 2. Collecting events from browsers

A server can keep an agent running beside the application. A browser page cannot: the user may close it, lose the network or have a wrong clock. Suppose a recipe site records events such as `recipe.save`. A busy user creates 30 events a minute, about 400 bytes each.

### Batch in memory

Recording an event only adds it to a bounded queue in memory and returns. Send a batch when the first limit is reached: 25 events, 16 KB or 10 s after the first queued event.

At 30 events a minute, 10 s collects 5 events (2,000 bytes), so the timer fires first. That is 6 requests a minute instead of 30. A 60 s timer would let the 25-event limit fire about every 50 s, but a crash could then lose up to 24 events instead of about 5. Larger batches mean fewer requests, later data and more loss.

### Send before the page disappears

A normal request may be cancelled when the page closes, and the `unload` event is unreliable, especially on phones. Flush when `visibilitychange` reports that the page is `hidden`, because this may be the last moment your code runs. `pagehide` is a useful addition.

Send this final batch with `navigator.sendBeacon`, or with `fetch` and `keepalive: true`. Both may finish after the page has gone. Browsers limit the total size of such requests still in progress to about 64 KiB, shared by both methods, so keep the batch small. `sendBeacon` returns `false` if the browser did not accept the data. `true` means only that it was queued, not that the server received it.

Compressing normal batches with gzip saves bandwidth. The browser API for this, `CompressionStream`, is asynchronous and may not finish while the page closes, so send the small final batch uncompressed.

### Keep unsent batches

If a request fails, save the batch in IndexedDB, a database inside the browser that survives a restart. Do the same with data that a beacon did not accept, but that late write can also be cut off.

- Retry with [backoff and jitter](../../02-core-concepts/06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md#exponential-backoff-with-jitter), and respect `Retry-After`. Do not retry a batch rejected as invalid.
- Set a size limit and a maximum age. Two hours offline produce 3,600 events, or 1.44 MB. With a 1 MB limit, 2,500 events fit. Drop the oldest 1,100 and report how many were dropped.
- Open tabs share this database. Let one tab at a time send saved batches, for example by holding a browser lock (Web Locks API).
- Delete a batch only after the server confirms it.

### Expect duplicates

The server may store a batch while its confirmation is lost. The browser then sends it again. Give each event a unique ID when it is created and keep that ID on every retry. The server ignores IDs it has already processed. It must [remember them](../../02-core-concepts/06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md#size-the-deduplication-window) for longer than the browser keeps retrying. If the browser drops events after 24 hours, remember IDs for somewhat more than 24 hours.

### Do not trust the client clock

Record three times: when the event happened and when the batch was sent, both from the client clock, and when it was received, from the server clock. Update the sent time on every attempt.

Suppose the client clock is 5 minutes fast. An event at 10:00:00 is recorded as 10:05:00. The batch is sent 8 s later, at client time 10:05:08, and the server receives it at 10:00:09. The difference is 10:00:09 − 10:05:08 = −4 min 59 s. Adding it to 10:05:00 gives 10:00:01. The remaining 1 s is network time. This is an estimate, and it fails if the clock was changed between the event and the sending.

Measure durations with `performance.now()`, which does not jump when the clock is corrected. End every timed action with a result: succeeded, failed, cancelled or timed out. Otherwise the slowest attempts, where users gave up, are missing from the data.

### Control volume and content

- **Define a session.** Create a random session ID and keep it in `sessionStorage`: it survives a reload, but belongs to one tab. Save the time of the last activity as well, and start a new ID after 30 minutes without activity. The 30 minutes are our choice, not a browser rule.
- **Sample by session.** Hash the session ID, as with a [flag percentage](../../04-Infrastructure-Components/09-service-discovery-configuration-and-coordination/README.md#a-percentage-that-stays-stable), and keep all or none of the session's routine events. Sampling single events would break sequences such as "open, edit, save". Store the rate so that totals can be estimated.
- **Add a remote off switch.** The server can lower the rate or stop collection without a new release.
- **Allow only listed fields.** Never collect typed text, passwords, tokens, email addresses or URL query strings. If you need to group events by user, use a [keyed hash](../02-encryption-and-key-management/04-data-classification-tokenization-and-masking.md) created on the server, not the plain user ID. Follow the user's consent choice.
- **Protect the page.** Limit events per second, catch SDK errors, and never make a user action wait for telemetry.

The receiving endpoint is public, so anyone can send it false data. Limit request size and rate, check event names and fields, put valid batches in a queue, and return `202`. The rest of the pipeline works as in section 1.

Do not use this path for payments, billing or audit records. Some browser events will always be lost or blocked, so write those records on the server.

## 3. Diagnosis workflow

```mermaid
flowchart TB
  A[Checkout SLO burn] --> B[Scope by region and version]
  B --> C{Safe change to revert?}
  C -->|yes| R[Roll back or disable flag]
  C -->|no| D[Find slow or failed traces]
  D --> E[Inspect critical spans]
  E --> F[Check resource metrics and logs]
  F --> M[Apply mitigation]
  R --> H[Verify recovery with the SLI]
  M --> H
```

The pattern: **metrics to detect and scope, traces to locate, logs and profiles to explain**, and the SLI again to verify recovery. Incident handling itself is in [Incident Response, Runbooks and Mitigation](../06-alerting-and-incident-response/02-on-call-incident-response-and-runbooks.md#6-recovery-verification).

## 4. Case: observability for an e-commerce checkout

Context: ~20 services, 5k checkout requests/s peak, Kafka between order and fulfilment, third-party payment provider. Optional design prompt: [E-commerce order system](../../06-case-design/02-specific-application-system/14-ecommerce-order-system/README.md).

| Concern | Decision |
|---|---|
| Instrumentation | OpenTelemetry SDK + auto-instrumentation in all services; shared semantic attribute list incl. `tenant.tier`, `checkout.step`, `payment.provider` |
| Propagation | W3C `traceparent` over HTTP/gRPC and Kafka headers; fulfilment consumer creates new trace with link to producer span |
| Metrics | RED per route; histograms (exponential); USE for DB pools, Kafka consumer lag + oldest message age; business: orders/min, payment success rate per provider |
| Logs | JSON, OTel log bridge adds trace IDs; INFO for lifecycle events, rate-limited ERROR; safe-field allowlist; 14 days hot, 90 days cold |
| Traces | Send all candidate spans to the tail sampler. Prioritize errors, traces over 1 s and approved investigations. Keep 10% of other traces. Retain for 7 days. |
| Exemplars | Enabled on duration histograms for metric → trace jumps |
| Cost | Per-team telemetry cost dashboard; cardinality limit 50k series per service |
| Diagnosis drill | Monthly game day: inject PSP latency, check that alert, dashboard, trace and logs find it within 10 min |

Example finding the design enables: payment success rate for `psp-a` drops 3% in `eu-west` only on Android version 8.4 → metric slice → traces show retries due to a new request signing header → logs show `401 invalid_signature` → rollback of client signing change.

## 5. Common mistakes

| Claim | Missing question | What to add |
|---|---|---|
| "We log everything" | Can you find it, and what does it cost? | Structured schema, sampling, retention tiers |
| "Average latency is 80 ms" | What about p99 and per route? | Histograms, percentiles |
| "We have tracing" | Does it cross the queue? Are errors sampled? | Propagation tests, tail sampling |
| "user_id label on metrics" | Cardinality | Logs/traces/wide events for high cardinality |
| "Monitoring is in the same cluster" | Who watches the watcher? | Independent alert path, dead man's switch |
| "Logs show the request body for debugging" | PII and secrets | Allowlist + redaction |

## 6. Design checklist

- [ ] Questions per journey defined; each mapped to a signal.
- [ ] RED for every service/route, USE for every resource/pool/queue, business KPIs for key journeys.
- [ ] Histograms for latency; bounded label sets; cardinality limits enforced.
- [ ] Structured logs with semantic conventions, `trace_id`/`span_id`, consistent severities.
- [ ] W3C Trace Context across HTTP, RPC, queues, workflows; propagation tested end-to-end.
- [ ] Sampling stage, loss limits and error retention defined. Measure drops before the tail decision.
- [ ] Redaction in SDK and collector; no secrets/PII in logs, spans or baggage.
- [ ] Non-blocking export; telemetry drop metrics monitored.
- [ ] Browser events batched, flushed when hidden, retried within a cap, and deduplicated by event ID.
- [ ] Retention and cost per signal; owners and budgets.
- [ ] Independent monitoring of the monitoring stack; deploys and flags annotated.

## 7. Review questions

- A customer reports one failed order from yesterday with an order ID. Walk through how you find the cause.
- Your log backend is down. What happens to the application?
- A new service is added that uses a custom HTTP client. How would you notice broken traces?
- Which three dashboards would the on-call open first, and what does each answer?
- What is your monthly telemetry cost per 1k requests, and what is the biggest line item?
