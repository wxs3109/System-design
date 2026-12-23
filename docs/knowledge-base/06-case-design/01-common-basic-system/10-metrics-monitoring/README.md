# Design a Metrics Monitoring System

Start with one time-series database. As ingestion and label cardinality grow, isolate tenants, keep dashboard queries off the alert path and monitor the system from outside it.

Start with the assumptions here. Follow the [design walkthrough](01-metrics-monitoring-progressive-design-mainline.md), then try the [closed-book exercises](02-metrics-monitoring-review-and-practice.md).

Optional: [Cardinality Control and Query Limits](optional/optional-cardinality-control-and-query-limits.md) and [Storage Encoding and Downsampling](optional/optional-storage-encoding-and-downsampling.md). See the [Parking Lot](PARKING-LOT.md) for when to extend the design.

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#2-functional-scope); [Service targets](#3-non-functional-assumptions) |
| Estimation | [Ingest and query costs](01-metrics-monitoring-progressive-design-mainline.md#2-back-of-the-envelope-estimates-that-change-decisions) |
| API and Data Model | [Samples, queries and rules](01-metrics-monitoring-progressive-design-mainline.md#1-requirements-and-the-data-model-first) |
| High-Level Architecture | [Write, read and alert paths](#6-target-architecture-map) |
| Deep Dive | [Rollups](01-metrics-monitoring-progressive-design-mainline.md#7-pressure-long-range-dashboards-are-slow-and-expensive); [Alert evaluation](01-metrics-monitoring-progressive-design-mainline.md#8-pressure-alerts-must-fire-within-30-seconds-independent-of-dashboard-load) |
| Trade-offs and Extensions | [Ingestion alternatives](01-metrics-monitoring-progressive-design-mainline.md#4-pressure-write-volume-and-series-count-exceed-one-node); [Retention and isolation](01-metrics-monitoring-progressive-design-mainline.md#11-trade-offs-and-where-to-stop) |

## 1. Case portrait

| Dimension | Agreement in this case |
|---|---|
| Primary archetype | Write-heavy, append-only time-series ingestion with aggregate reads (General Basic System) |
| Core invariants | An acknowledged sample is queryable by its tenant and time range until retention expires; grouping suppresses duplicate notifications in normal operation, but partitions may cause repeats |
| Quality-attribute priority | Ingestion availability → Alert freshness → Query latency → Long-term storage cost |
| Traffic / data shape | 10,000,000 samples/s steady, small values (timestamp + float), very high write/read ratio; reads are range aggregates dominated by the last hours |
| Failure strategy | Agents buffer and retry on ingest failure; partial data is labelled partial, never silently presented as complete; alerting has its own path and is monitored from outside |
| Security boundaries | Tenant isolation on write and query, label values must not carry secrets or PII, query cost limits per tenant |
| Key patterns | Pull/push collection, sharding by series hash, replication factor 3 with quorum write, Write-Ahead Log, columnar chunk compression, downsampling, inverted label index, Backpressure, dead-man switch |

## 2. Functional scope

Core functions:

- Collect metrics from services and hosts (pull scraping and push via agent), validate names and labels.
- Store raw samples, query by label selectors and time range with aggregations (`sum`, `rate`, percentiles from histograms).
- Downsample old data and enforce retention.
- Evaluate alerting rules periodically, deduplicate, group, silence and route notifications.
- Serve dashboards (a dashboard is just a set of saved queries).

Out of scope:

- Logs and traces as a unified store (the label model and storage engine differ; see the [Parking Lot](PARKING-LOT.md)).
- Unbounded label cardinality, such as `user_id` or `request_id` labels; they are rejected, not stored.
- Exact billing counters: metrics are operational signals that tolerate measurable loss.
- Machine-learning anomaly detection, SLO product UI, on-call scheduling.
- Cross-region global query view (one region is the unit in this case).

## 3. Non-functional assumptions

| Item | Assumption | Why it matters |
|---|---|---|
| Ingest | 10,000,000 samples/s steady (~13M/s ceiling), ~1,000 tenants, ~2,000,000 scrape targets | Forces horizontal sharding of the write path |
| Active series | 200,000,000 in the 2-hour in-memory window | Drives ingester memory and index size |
| Scrape interval | 15 s default | 200M series / 15 s ≈ 13M samples/s ceiling; steady 10M/s |
| Query | P99 < 2 s for the last-hour dashboards; ~5,000 queries/s, mostly repeated by dashboards | Forces caching and query splitting |
| Alert | P99 < 30 s from sample timestamp to the alert manager for immediate rules | Forces a short evaluation interval and a fast path for recent data |
| Availability | 99.99% monthly ingest availability; acknowledged-sample loss < 0.01% measured | Forces replication and agent buffering |
| Retention | Raw 15 days, 5-minute rollups 13 months | Forces a two-tier store (local blocks + object storage) |
| Self-monitoring | Failure of the pipeline detected within 2 minutes from outside it | Forces a dead-man signal on an independent path |

These numbers drive reasoning; they are not a product SLA.

## 4. External semantics

```text
Write(tenant, samples)
    → ACK | RETRYABLE_ERROR | REJECTED(limit)
Query(tenant, expression, start, end, step)
    → matrix, partial flag, warnings
Rule(tenant, expression, for_duration, labels)
    → inactive | pending | firing | resolved
```

- `ACK` means the sample is in the WAL of a write quorum (2 of 3 replicas; durable against power loss only if the WAL group commit fsyncs before acknowledging, which this case assumes) and will be visible to queries within ~1 second.
- `RETRYABLE_ERROR` means nothing is promised; the agent retries with the same samples. Duplicate samples (same series, same timestamp, same value) are idempotent.
- `REJECTED(limit)` is not retried: permanent rejection such as invalid labels, a new-series cap or a timestamp outside the allowed window. Temporary rate throttling is retryable with backoff.
- A query result is either complete or explicitly `partial`; it is never silently missing a shard.

## 5. Core invariants

1. An acknowledged sample is stored on at least two replicas before `ACK`.
2. A series identity is the tenant, metric name and sorted, normalized label set; the same identity routes to the same replica set while placement is stable.
3. Within one series, accepted timestamps are monotonic per ingester (or within a small, bounded out-of-order window); out-of-window or conflicting samples are rejected and exact duplicates deduplicated, never double-counted.
4. Tenant A can never read or exhaust tenant B's series, query or alert capacity.
5. A downsampled value is derived only from compacted raw blocks; raw data is deleted only after its rollup is written.
6. For an unsilenced firing group, aim for one notification per route and repeat interval. During an alert manager partition, prefer duplicate notifications to silence. Provider delivery is a separate outcome.
7. The monitoring system's own health is observed by something that does not depend on it.

## 6. Target architecture map

```mermaid
flowchart TB
    App["Services / Agents"] -->|remote write, batched| GW["Write Gateway: auth, limits"]
    GW --> Dist["Distributor: hash series → replicas"]
    Dist --> I1["Ingester 1: WAL + head"]
    Dist --> I2["Ingester 2"]
    Dist --> I3["Ingester N"]
    I1 -->|2h blocks| OS[("Object Storage")]
    I2 --> OS
    I3 --> OS
    OS --> Comp["Compactor: merge, dedup, downsample, retention"]
    Comp --> OS
    U["Dashboards / API"] --> QF["Query Frontend: split, cache, limits"]
    QF --> Q["Querier"]
    Q --> I2
    Q --> I3
    Q --> I1
    Q --> SG["Store Gateway"]
    SG --> OS
    Rules["Rule evaluator"] -->|recent data| I1
    Rules --> I2
    Rules --> I3
    Rules -->|older data| SG
    Rules --> AM["Alert Manager: dedup, group, silence"]
    AM --> Notify["Pager / Chat / Email"]
    AM -.->|watchdog heartbeat| External["External receiver"]
```

## 7. Core topics

- Pull versus push collection, timestamps and the label model: [Synchronous, Asynchronous and Event-Driven](../../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/README.md).
- Sharding by series hash and hot tenants: [Partition, Sharding and Hotspot](../../../02-core-concepts/08-partition-sharding-and-hotspot/README.md).
- Replication and quorum: [Replication, Quorum and Conflict Handling](../../../02-core-concepts/03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md).
- Hot and cold tiers: [Online Data and Analytical Data](../../../03-data-and-storage/07-online-data-and-analytical-data/README.md), [Large Object and Object Storage](../../../03-data-and-storage/06-large-object-and-object-storage/README.md), [Schema Evolution and Data Life Cycle](../../../03-data-and-storage/09-schema-evolution-and-data-life-cycle/README.md).
- Backpressure on the write path: [Queueing, Backpressure and Overload Protection](../../../02-core-concepts/02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md).
- Self-monitoring and degradation: [Recovery Drill, Observability and Case Studies](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md).

## 8. Completion standards

Without the documents, you can:

- Derive the architecture from one TSDB in five minutes, naming the pressure behind each component.
- Estimate storage (raw and rollup), ingester count and ingest bandwidth, and say which number changed a decision.
- Explain why the series hash, not the tenant, is the shard key, and how a hot tenant is still contained.
- Explain what `ACK` means and what is lost when an ingester crashes before and after the WAL fsync.
- Explain why cardinality, not sample rate, is usually what breaks a TSDB, and where it is limited.
- Explain why alert evaluation must not share fate with dashboard queries, and how two evaluator replicas avoid double paging.
- Explain how you would know the monitoring system is down.

For a worked failure analysis, see the [design review](REVIEW.md).
