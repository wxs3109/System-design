# Choosing SLIs: Availability, Latency, Correctness and Freshness

## 1. What problem this solves

Teams often measure what is easy (CPU, pod restarts, "service is up") rather than what users feel. A pod can be up while every request fails authorization; a database can be healthy while the search index is three hours stale. An SLI must capture the **user's experience of a journey**.

## 2. SLI as a ratio

For an event-based SLI, divide the number of good events by the number of valid events. Multiply by 100 to express the result as a percentage. If there are no valid events, report no data, not perfect service.

- **Valid** excludes what you should not be judged on: requests rejected because of invalid input (4xx), health checks, synthetic traffic (or counted separately), traffic from abusive clients that were deliberately blocked.
- **Good** is defined per SLI type below.

Sum the good counts and valid counts separately across instances or regions, then divide. Averaging regional percentages gives small regions too much weight.

## 3. SLI types

| Type | Good event | Typical for | Measurement point |
|---|---|---|---|
| **Availability** | Valid request succeeds without a server error, timeout or connection failure | Request/response APIs | Load balancer logs, client telemetry |
| **Latency** | Request succeeds within threshold T | Interactive APIs, pages | Server histogram at the edge, real user monitoring |
| **Correctness / quality** | Response was correct (verified) or full-quality (not degraded) | Payments, search, pricing, recommendations | Probers with known answers, reconciliation, degradation flags |
| **Freshness** | Data read is newer than threshold T | Replicas, feeds, search indexes, dashboards | Watermark age / heartbeat records |
| **Coverage / completeness** | Records processed out of records expected | Batch and streaming pipelines | Pipeline counters vs source counts |
| **Durability** | Objects readable as written | Storage | Periodic integrity scans |
| **Timeliness** | Expected job finishes by its deadline | Batch processing | Job scheduler metrics |

### Latency SLIs use thresholds, not averages

"p99 < 300 ms" is a statement about a percentile in some window; "99% of requests complete in < 300 ms" is a ratio and aggregates correctly. Use two thresholds for different user tolerances: e.g. 90% < 100 ms and 99% < 500 ms. Count timeouts and errors as **not good** for latency too, or failed fast requests will improve your latency SLI.

### Correctness is the one teams forget

A system that returns wrong prices quickly is worse than one that is down. Techniques:

- **Black-box probers** issue requests with known correct answers (synthetic accounts, canary data).
- **Reconciliation** compares two independent sources (ledger vs payment provider, see [DLQ, replay, reconciliation and verification](../../02-core-concepts/06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md#reconciliation-catches-failures-that-retries-miss)).
- **Degradation marker**: responses served from fallback (stale cache, default recommendations) are marked and counted as "degraded", a separate quality SLI.

### Freshness for asynchronous systems

```mermaid
flowchart TB
  P["Producer writes heartbeat<br/>ts=now every 10s"] --> Q[("Pipeline / replica / index")]
  Q --> R[Reader checks newest heartbeat]
  R --> F["freshness = now - heartbeat.ts"]
```

Inject a heartbeat record at the source and measure its age where users read. A heartbeat measures the path it actually follows. Use one per relevant partition, account for clock skew and verify that heartbeats do not bypass the queues or caches that serve real data.

## 4. User perspective vs component perspective

```mermaid
flowchart TB
  U[User] --> CDN --> GW[Gateway] --> S1[Service A] --> DB[(DB)]
  S1 --> S2[Service B]
  m1((Client RUM)) -.-> U
  m2((Edge SLI)) -.-> GW
  m3((Component SLI)) -.-> S1
```

| Measurement point | Sees | Misses |
|---|---|---|
| Client (RUM, mobile SDK) | Instrumented user experience including network delay | Noisy (user networks), delayed, sampled |
| Edge / load balancer | Requests and failures observed at that edge | Client network, DNS, CDN issues before the LB |
| Service itself | Its own processing | Requests that never reached it (LB 502, connection refused) |

Measure the **journey SLO** at the client or edge and component SLOs at their callers. For five independent serial dependencies that must all succeed, each with availability 0.999, journey availability is about $0.999^5 \approx 0.995$ (rounded). Each dependency therefore needs a tighter target to deliver 99.9% end to end. Shared failures, retries and fallbacks change this calculation. Measure the actual journey directly.

Internal platforms (databases, queues) publish SLOs to their consumers, which lets dependents design for the published level (retries, caching, degradation) instead of assuming 100%.

## 5. Choosing per journey

Pick 3–5 critical user journeys, not every endpoint:

| Journey | SLIs |
|---|---|
| Browse product page | Availability, latency (edge), degraded-response ratio |
| Checkout | Availability, latency, correctness (order total matches ledger), payment success rate excluding user declines |
| Search | Availability, latency, freshness of index (< 5 min), zero-result anomaly |
| Notifications | Delivery within 1 min (freshness), completeness |
| Nightly report | Completed by 06:00 (timeliness), correctness by reconciliation |

## 6. Failure modes

- SLI measured at the service misses outages at the load balancer → always measure at the edge too.
- Excluding too much from "valid" (all 4xx) hides a broken client release that sends invalid tokens → monitor 4xx rate separately.
- Synthetic probes only → miss real-user paths and data-dependent failures; combine probes with real traffic SLIs.
- SLIs without per-region/tenant slicing hide a total outage for a small region inside a healthy global ratio → evaluate SLOs per region or cell for alerting.
