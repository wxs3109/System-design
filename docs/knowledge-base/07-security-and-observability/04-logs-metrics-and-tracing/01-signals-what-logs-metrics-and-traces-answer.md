# Signals: What Logs, Metrics and Traces Answer

## 1. What problem this solves

Teams often collect "everything" and still cannot answer basic questions during an incident, because each signal was added ad hoc. Start from the **questions**, then choose the signal.

| Question | Best signal |
|---|---|
| Is the user-facing journey healthy right now? | Metrics (SLI) |
| Since when, and which region/version/tenant? | Metrics with dimensions |
| Which service or dependency in the path is slow? | Traces |
| What exactly happened for request X / user Y? | Logs (and the trace) |
| Which code is burning CPU? | Continuous profiles |
| What changed? | Change events (deploys, flags, config) |

## 2. Metrics

A metric is a numeric time series identified by name + labels:

```text
http_server_request_duration_seconds_bucket{service="checkout",route="/v1/orders",method="POST",status_class="5xx",region="eu-west",le="0.5"}
```

Types (OpenTelemetry / Prometheus):

- **Counter**: monotonically increasing (requests, errors, bytes). Query as rate.
- **Gauge**: current value (queue depth, memory, connections).
- **Histogram**: distribution of values in buckets; percentiles computed at query time and **aggregatable across instances**. Prefer histograms over pre-computed percentiles (you cannot average p99s). Exponential/native histograms give high resolution at low cost.

### Cardinality

Each unique label combination is a separate series. `user_id` or `request_id` as a label creates millions of series and breaks the metrics backend and the bill. Rules:

- Labels are **bounded enums**: route template (`/orders/{id}`, not `/orders/123`), status class, region, version, tenant tier.
- Per-tenant metrics only if tenant count is bounded or for top-N tenants; otherwise use logs/traces or a high-cardinality analytics store.
- Track active series count per service as a metric itself and enforce limits in the pipeline.

## 3. RED, USE and the four golden signals

| Method | For | Metrics |
|---|---|---|
| **RED** (Tom Wilkie) | Request-driven services | **R**ate, **E**rrors, **D**uration |
| **USE** (Brendan Gregg) | Resources: CPU, disk, NIC, pools, queues | **U**tilization, **S**aturation, **E**rrors |
| Four golden signals (Google SRE book) | User-facing systems | Latency, traffic, errors, saturation |

```mermaid
flowchart LR
  subgraph Service[RED per service and route]
    R[Rate] --- E[Errors] --- D[Duration histogram]
  end
  subgraph Resources[USE per resource]
    U[Utilization] --- S[Saturation<br/>queue length, wait time] --- ER[Errors]
  end
  Service -- "slow because?" --> Resources
```

RED tells you **that** users are hurt; USE tells you **which resource** is the bottleneck. Saturation is the most predictive: a thread pool with growing queue wait time will hurt latency before utilization hits 100%.

Measure errors carefully: count failures as the **client** experiences them (timeouts, 5xx, and business failures returned as 200 with error body), and separate client errors (4xx) that are not your fault — but watch sudden 4xx spikes, which often mean a broken client release or an auth regression.

## 4. Business metrics

Technical metrics can be green while the business is broken: orders placed per minute drops to zero because a payment provider returns success with an empty body, or a feature flag hides the checkout button.

- Track **business KPIs as operational metrics**: orders/min, signups, payments succeeded, messages delivered, searches with zero results, playback starts.
- Compare to the same time last week (seasonality) rather than static thresholds.
- These are often the best **symptom** alerts (see [Alerting on Symptoms and Alert Fatigue](../06-alerting-and-incident-response/01-alerting-on-symptoms-and-alert-fatigue.md)).

## 5. Logs and traces in brief

- **Logs**: discrete events with context. Structured JSON, levels, correlation IDs. Detailed in [Structured Logs, Correlation and Sampling](02-structured-logs-correlation-and-sampling.md).
- **Traces**: a tree of spans for one request across services, with timing and attributes. Detailed in [Distributed Tracing and Context Propagation](03-distributed-tracing-and-context-propagation.md).
- **Exemplars** link the two worlds: a histogram bucket stores a sample `trace_id`, so from a latency spike on a dashboard you jump straight to a slow trace.
- **Wide events**: one rich structured event per request per service, with dozens of fields (user tier, feature flags, cache hit, DB time). Stored in a columnar store, they allow ad-hoc slicing by any dimension, bridging metrics and logs. This is the approach behind "observability 2.0" tools; it trades storage for query flexibility.

## 6. Choosing signals per component

| Component | Must have |
|---|---|
| API / service | RED per route; trace spans; request log or wide event |
| Queue / stream consumer | Lag (messages and **age of oldest**), processing rate, error/DLQ rate |
| Database | Query latency histogram, connections in use/waiting, replication lag, slow-query log |
| Cache | Hit ratio, evictions, latency, memory |
| Batch / workflow | Last success time, duration, records processed, freshness of output |
| Client (web/mobile) | Real user monitoring: page load, Core Web Vitals, crash rate, app start time |

Async systems need **age-based** metrics: a queue with low depth but a message stuck for an hour is a broken system that depth alone does not show.

## 7. Failure modes

- Averages hide tails: always histograms and percentiles (p50, p95, p99), plus max for small populations.
- Metrics scraped from instances that are dying disappear exactly when needed; push critical failure counters from the caller side too (client-side metrics show what server-side cannot, e.g. connection refused).
- Dashboards with 80 panels and no question they answer.
- Unbounded label introduced in one deploy takes down the metrics backend for everyone → cardinality limits in the pipeline.

[Return to the entrance of this chapter](README.md) · [Next section: Structured Logs, Correlation and Sampling](02-structured-logs-correlation-and-sampling.md)
