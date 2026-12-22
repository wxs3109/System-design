# Logs, Metrics and Tracing

Observability is the ability to answer **new** questions about a running system from the outside, without shipping new code. Monitoring answers questions you predicted ("is CPU high?"); observability lets you ask "why are checkout requests from tenant t-7 on Android slow since 14:05?". The three classic signals — metrics, logs, traces — plus profiles and events, are only useful when they share identifiers and are designed together.

Answers in this chapter:

- Which question each signal answers, and what it costs;
- RED, USE and business metrics; cardinality and histograms;
- Structured logs, correlation IDs, sampling, retention, cost and privacy;
- Distributed tracing, W3C Trace Context propagation across sync and async boundaries, and OpenTelemetry;
- How these pieces form a pipeline and a diagnosis workflow.

## Chapter Navigation

1. [Signals: What Logs, Metrics and Traces Answer](01-signals-what-logs-metrics-and-traces-answer.md)
2. [Structured Logs, Correlation and Sampling](02-structured-logs-correlation-and-sampling.md)
3. [Distributed Tracing and Context Propagation](03-distributed-tracing-and-context-propagation.md)
4. [Telemetry Pipeline, Case Study and Checklist](04-telemetry-pipeline-case-study-and-checklist.md)

The design of a metrics storage system itself (time-series database, ingestion, downsampling) is a separate case: [Metrics monitoring](../../06-case-design/01-common-basic-system/10-metrics-monitoring/README.md). How latency should be measured (percentiles, coordinated omission) is in [Metrics definition and correct measurement](../../02-core-concepts/02-latency-throughput-and-tail-latency/01-metrics-definition-and-correct-measurement.md).

## One minute judgment method

1. For the system's main user journeys, can you tell **right now** whether they are working? (metrics)
2. When one is broken, can you tell **where** in the call graph? (traces)
3. Once located, can you tell **why** for a specific request? (logs, profiles)
4. Can you narrow down a metric by service, version, region and time, then connect a log to its trace by `trace_id`? Keep per-request IDs out of metric labels: each distinct combination creates a time series.
5. What does the telemetry **cost** per month, and which part is never queried?
6. Can telemetry leak **sensitive data** or crash the service if the backend is down?

## Core trade-offs

| Signal | Cost profile | Strength | Weakness |
|---|---|---|---|
| Metrics | Cheap per event, cost grows with **cardinality** | Aggregates, alerting, long retention | Lose individual request detail |
| Logs | Cost grows with **volume** | Rich detail, arbitrary text | Expensive at scale, hard to aggregate unless structured |
| Traces | Cost grows with volume × spans, controlled by **sampling** | Causality across services, latency breakdown | Sampling misses rare cases unless tail-based |
| Profiles | Low overhead continuous sampling | CPU/memory hot spots per code line | Not request-scoped by default |

## A principle

Instrument at **boundaries** (inbound request, outbound call, queue produce/consume, database query) with a common context, and let the pipeline decide sampling and retention. Telemetry is a data product with consumers, schemas, a budget and an owner.

Related: [Recovery drill, observability and case studies](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md), [Runtime correctness and observability of async systems](../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/04-runtime-correctness-ordering-backpressure-retry-and-observability.md).
