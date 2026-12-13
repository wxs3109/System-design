# Structured Logs, Correlation and Sampling

## 1. What problem this solves

Free-text logs (`"Error processing order 123 for user bob"`) are cheap to write and expensive to use: you cannot filter, aggregate or join them reliably, and they leak data. At scale, logs become the largest observability cost. Structured, correlated and sampled logs keep the detail you need at a cost you can defend.

## 2. Structured logging

Log key-value events, typically JSON, with a stable schema:

```json
{
  "timestamp": "2026-12-13T08:15:02.113Z",
  "severity": "ERROR",
  "service.name": "checkout",
  "service.version": "2026.12.13-4f2a",
  "deployment.environment": "prod",
  "cloud.region": "eu-west-1",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "span_id": "00f067aa0ba902b7",
  "tenant.id": "t-7",
  "event.name": "payment.authorization.failed",
  "order.id": "o-991",
  "payment.provider": "psp-a",
  "error.type": "timeout",
  "duration_ms": 3004,
  "message": "payment authorization timed out"
}
```

Rules:

- **Event name** is a stable identifier (`payment.authorization.failed`), not a sentence; the message is for humans.
- Use **OpenTelemetry semantic conventions** for common fields (`service.name`, `http.request.method`, `http.response.status_code`, `error.type`) so tools and queries work across services.
- **Resource attributes** (service, version, region, host/pod) are attached by the SDK, not hand-written.
- **Severity means something**: ERROR = needs attention or indicates a failed operation; WARN = degraded but handled; INFO = significant business/lifecycle event; DEBUG = off in production by default, enable dynamically per service/tenant.
- One event per meaningful thing, not one per function call.

## 3. Correlation IDs and context

```mermaid
flowchart LR
  C[Client<br/>request id r-1] --> G[Gateway<br/>trace_id T]
  G --> A[Orders<br/>trace_id T, span a]
  A --> B[Payments<br/>trace_id T, span b]
  A -- message with traceparent --> Q[(Queue)]
  Q --> W[Fulfilment worker<br/>trace_id T or link]
```

- Use the **W3C Trace Context** `trace_id` as the correlation ID everywhere; avoid a separate homemade `X-Request-ID` that drifts. If a client-supplied request ID exists, log it as an attribute too.
- The logging library reads the active trace context automatically (OpenTelemetry log bridges), so every log line carries `trace_id` and `span_id` without developers passing them.
- Return the trace ID to the client in error responses (`"trace_id"` in problem+json or a response header) so support tickets can be traced directly.
- **Business IDs** (`order.id`, `tenant.id`) as attributes let you find everything about one order across services and days, beyond one trace.

Propagation mechanics, including across queues, are covered in [Distributed Tracing and Context Propagation](03-distributed-tracing-and-context-propagation.md).

## 4. Sampling and volume control

| Technique | How | Use for |
|---|---|---|
| Level filtering | Drop DEBUG in prod | Baseline |
| Head sampling | Keep x% of requests' logs, decided at start (consistent with trace sampling) | High-volume success paths |
| Always keep errors | Bypass sampling for WARN/ERROR | Diagnosis |
| Rate-limited logging | Max N identical events per second, with a "suppressed K" count | Error storms |
| Tail-based decision | Buffer per trace, keep if slow or failed | Pairs with tail-sampled traces |
| Aggregation into metrics | Convert repetitive logs into counters | "Request completed" lines |
| Tiered storage | Hot (days, indexed) → warm → cold object storage (months, scan only) | Compliance and rare investigations |

Error storms are a failure mode in themselves: a downstream outage makes every request log a stack trace, multiplying log volume 100×, saturating the log agent, disk and network, and slowing the service. Rate-limit identical errors and make log shipping **non-blocking** with bounded buffers that drop (and count drops) rather than block application threads.

## 5. Retention, cost and privacy

| Data | Typical retention | Notes |
|---|---|---|
| Debug/application logs | 7–30 days hot | Most queries are within 48 h |
| Access/request logs | 30–90 days | Security investigations |
| Audit logs | 1–7 years | Separate store, append-only (see [Authorization Models, Tenant Isolation and Audit](../01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md)) |
| Metrics | 13 months downsampled | Year-over-year comparison |
| Traces | 7–30 days | Sampled |

Cost levers: drop unused fields, sample success paths, route by value (security-relevant logs to SIEM, debug logs to cheap storage), and **show each team its telemetry bill**.

Privacy: logs are the most common accidental PII store.

- Never log credentials, Tokens, cookies, full card numbers, request bodies of sensitive endpoints.
- Allowlist fields per event; redact in the SDK and again in the collector.
- Log IDs, not names/emails; if needed, keyed-hash identifiers.
- Apply data residency and deletion requirements to logs too; see [Data Classification, Tokenization and Masking](../02-encryption-and-key-management/04-data-classification-tokenization-and-masking.md).
- Log access itself is audited — logs are sensitive data.

## 6. Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| Synchronous log writes to remote backend | Backend slowness becomes app latency | Local async agent, bounded buffer, drop with counter |
| Disk full from logs | Node crash | Rotation, size caps, volume limits |
| Inconsistent field names (`userId`, `user_id`, `uid`) | Queries miss data | Shared schema, semantic conventions, lint |
| Sampling drops the one request a customer reports | No evidence | Always-keep errors, tail sampling, dynamic per-tenant debug |
| Clock skew between hosts | Misordered timelines | NTP/chrony monitoring; rely on trace span parent-child, not timestamps alone |

[Previous section: Signals: What Logs, Metrics and Traces Answer](01-signals-what-logs-metrics-and-traces-answer.md) · [Return to the entrance of this chapter](README.md) · [Next section: Distributed Tracing and Context Propagation](03-distributed-tracing-and-context-propagation.md)
