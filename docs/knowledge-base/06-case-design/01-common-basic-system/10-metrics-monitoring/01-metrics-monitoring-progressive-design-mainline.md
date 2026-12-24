# Metrics Monitoring: Progressive design

For each change, explain:

> Pressure or failure → Why the current solution fails → Minimum new mechanism → Guarantee obtained → Cost and boundary

The scope is one region, many tenants, numeric time series. Logs, traces and global cross-region views are not on the main line.

## 1. Requirements and the data model first

### Clarify in the first minutes

- Who writes? Services expose counters, gauges and histograms; host agents push. Who reads? Dashboards (humans), alert rules (machines), and ad-hoc debugging.
- What is the freshness need? Alerts within 30 s; dashboards within seconds.
- What loss is acceptable? Metrics tolerate measurable, small loss; they are not a ledger. That single answer allows the whole design to favour availability over strict consistency.

### The sample and the series

```text
series   = tenant + metric name + sorted label set
           e.g. tenant=t42, http_requests_total
                {service="cart", method="POST", code="500", pod="cart-7f9"}
sample   = (timestamp_ms, float64 value)
```

The series identity is the unit of everything: routing, compression, indexing and limits. A sample is tiny (16 bytes raw); the label set is large (often 200–500 bytes) but repeated, so it is stored once per series, not once per sample.

**Cardinality** is the number of distinct series. A label whose values are unbounded (`user_id`, `request_id`, full URL path) multiplies series without limit. This, not sample rate, is the classic way a TSDB dies.

### Minimal API

```text
POST /api/v1/write      batched, compressed samples (protobuf + snappy, for example)
GET /api/v1/query_range
    query = sum by (code)(rate(http_requests_total{service="cart"}[5m]))
    start = 12:00 UTC
    end   = 13:00 UTC
    step  = 30s
PUT  /api/v1/rules/{group}   rule group: expr, for, labels, annotations
GET / DELETE /api/v1/rules/{group}   inspect or remove the group
```

Counters are cumulative and reset on process restart; `rate()` handles resets on read. That is why services export cumulative counters rather than per-interval deltas: missing a scrape reduces resolution. Counts across an unobserved reset can still be lost.

The example shows decoded query parameters for a one-hour range. It selects the cart service, computes a rate over a five-minute window and sums by response code. The step controls how often to produce a result, not the length of that window.

## 2. Back-of-the-envelope estimates that change decisions

Start with targets × series per target ÷ collection interval. For example, 500,000 targets × 100 series every 10 s produce 5 M samples/s. Use the active series and interval below for this larger case.

| Quantity | Calculation | Result | Decision it forces |
|---|---|---|---|
| Steady ingest | 200M active series / 15 s interval ≈ 13M/s ceiling; observed | 10M samples/s | One node cannot take it; shard the write path |
| Wire ingress | ~30 B/sample after batch compression (labels amortized) × 10M | ~300 MB/s ≈ 2.4 Gbit/s | A fleet of stateless distributors, not one gateway box |
| Replicated writes | 10M × replication factor 3 | 30M samples/s into ingesters | Choose RF=3 knowingly; it triples memory |
| Head memory | ~5 KB per in-memory series (labels, index postings, open chunk) × 200M × 3 | ~3 TB RAM | **Memory per series, not samples/s, sizes the ingester fleet**: ~60 ingesters at ~50 GB usable each |
| Raw storage | ~1.5 B/sample with delta-of-delta + XOR compression × 10M × 86,400 | ~1.3 TB/day, ~19 TB for 15 days (one copy after dedup) | Local disk cannot keep 15 days cheaply per replica; flush to object storage |
| Rollup storage | 200M series × 288 points/day × ~10 B (min, max, sum, count, last) | ~0.6 TB/day, ~230 TB for 13 months | Rollups mainly buy **query speed** (20× fewer points), not dramatic storage savings; object storage makes 230 TB affordable |
| Dashboard query | 30-day panel over 10,000 series at 15 s = 10,000 × 172,800 | ~1.7 billion raw samples | Read 5-minute rollups instead (~86M points, 20× fewer). The 2 s target covers only last-hour dashboards; agree a separate target for 30-day panels |
| Alert load | 200,000 rules / 15 s evaluation interval | ~13,000 evaluations/s, each touching recent data only | Rule evaluation can query ingesters directly; it must not wait behind dashboard scans |

Compression numbers are typical of Gorilla-style encoding; see [Storage Encoding and Downsampling](optional/optional-storage-encoding-and-downsampling.md). They are estimates for elimination, not a benchmark.

## 3. Minimal design: one scraper, one TSDB

```mermaid
flowchart TB
    S1["Service A /metrics"] --> P["Scraper + TSDB"]
    S2["Service B /metrics"] --> P
    P --> Disk[("Local disk")]
    D["Dashboard"] --> P
    P --> A["Alert rules → notifier"]
```

One process discovers targets, scrapes every 15 s, appends to an in-memory head with a WAL, cuts 2-hour immutable blocks to local disk, and evaluates rules locally.

Why start here: it already has the right data model and the right **pull** semantics. Pull gives free liveness (`up == 0` when a scrape fails), a central place to control rate, and no client-side retry storms. Push is still needed for short-lived jobs and for agents behind NAT; the design accepts both at the write API, and a scraper is simply one more writer.

This works up to roughly a few million active series and a few hundred thousand samples/s per node. Our numbers are 100× beyond that.

## 4. Pressure: write volume and series count exceed one node

### Why the single node fails

200M series need ~1 TB of head memory even without replication; 10M samples/s exceeds what one WAL and one index can absorb.

### Minimal mechanism: distributor plus sharded, replicated ingesters

```mermaid
sequenceDiagram
    participant A as Agent
    participant D as Distributor
    participant I1 as Ingester (replica 1)
    participant I2 as Ingester (replica 2)
    participant I3 as Ingester (replica 3)
    A->>D: write batch (tenant t42)
    D->>D: auth, validate labels, check tenant limits
    D->>D: hash tenant, metric and labels for this series
    par Replica A
        D->>I1: append
    and Replica B
        D->>I2: append
    and Replica C
        D->>I3: append
    end
    I1-->>D: durable WAL append
    I2-->>D: durable WAL append
    D-->>A: ACK after 2 of 3
```

- **Shard key = hash of tenant + metric name + full label set.** Hashing by tenant alone would put a 20M-series tenant on one node; hashing by series spreads every tenant over all ingesters. The cost: a query for one tenant must fan out to all ingesters (see [query fan-out](01-metrics-monitoring-progressive-design-mainline.md#7-pressure-long-range-dashboards-are-slow-and-expensive)).
- **Consistent hashing ring** with virtual tokens, so adding an ingester moves ~1/N of series. The ring membership lives in a coordination store; see [Service Discovery, Configuration and Coordination](../../../04-Infrastructure-Components/09-service-discovery-configuration-and-coordination/README.md).
- **Replication factor 3, write quorum 2.** One ingester can be down or rolling without failing writes. Reads merge replicas and deduplicate identical (series, timestamp) samples.
- Distributors are stateless and scale behind a load balancer.
- **HA collector pairs** (two agents scraping the same targets for availability) produce the same series with slightly different timestamps, so per-sample dedup does not catch them. The distributor keeps a per-tenant/cluster "elected replica" label (the HA tracker pattern): it accepts samples from one replica and drops the other's until the elected one stops sending for a timeout, then fails over.

Invariant protected: an acknowledged sample is on two replicas ([invariant 1](README.md#5-core-invariants)), and a series always maps to the same replica set while the ring is stable ([invariant 2](README.md#5-core-invariants)).

### Alternatives and costs

| Option | Why not (here) |
|---|---|
| Put Kafka in front of ingesters | A [partitioned log](../../../04-Infrastructure-Components/07-event-streaming-platforms/README.md) between distributors and TSDB writers absorbs bursts and lets writers replay after an outage. It adds a replicated cluster and another hop. A log acknowledgement means buffered, not queryable: consumer lag can delay alerts. Choose it for a longer buffer or several consumers; here agents buffer briefly and ingesters replicate the write-ahead log instead. |
| Shard by tenant | Simple isolation, but hot tenants exceed a node; mixed approach (shuffle sharding: each tenant gets a subset of K ingesters) is a good refinement for isolation, see [tenant limits](01-metrics-monitoring-progressive-design-mainline.md#6-pressure-one-tenant-explodes-cardinality) |
| Hierarchical federation (each team's TSDB, then a global one) | Cheap start; global queries are slow and alerting is fragmented |

Reference for routing and rebalancing: [Shard Key and Routing Strategy](../../../02-core-concepts/08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md), [Rebalancing, Migration and Failure](../../../02-core-concepts/08-partition-sharding-and-hotspot/03-rebalancing-migration-and-failure.md).

## 5. Pressure: ingesters crash and local disk is finite

### Failure window

An ingester holds ~2 hours of samples in memory. If it crashes:

- Before WAL write: the sample was not acknowledged by this replica; the other two may still have it. No acknowledged loss if quorum succeeded.
- After WAL write, before block flush: the WAL is replayed on restart (minutes for ~50 GB of head). During replay that replica is not ready; RF3 covers it.
- Disk lost entirely: data exists on the other two replicas for the last 2 hours; older data is already in object storage.

### Minimal mechanism: WAL + immutable blocks in object storage

1. Ingester appends each accepted sample to a WAL (group-committed every few ms; fsync policy is a durability/latency knob).
2. Every 2 hours, it cuts an immutable block (chunks + label index) and uploads it to object storage. Only after a successful upload is the WAL truncated.
3. Three replicas upload three nearly identical blocks; the **compactor** merges them, deduplicates, and produces one block per tenant per time range.

Object storage moves about 19 TB of raw blocks off the hot tier. Its durability depends on the chosen redundancy and repair contract; see [Large Object and Object Storage](../../../03-data-and-storage/06-large-object-and-object-storage/README.md).

Guarantee: after the flush, no single machine loss loses data; within the 2-hour window, loss requires two of three replicas to lose their WAL.

Cost: the 2-hour head means queries for the recent window must hit ingesters, and older data must go through a store gateway that reads blocks from object storage (with an index cache).

### Agent-side buffering

Agents keep a bounded on-disk queue (for example, 2 hours of their own samples) and retry `RETRYABLE_ERROR` with exponential backoff and jitter. A ten-minute outage need not lose samples if buffers survive, replay preserves per-series order and the backlog drains within the ingestion window. Beyond the buffer, the oldest samples are dropped and counted, which makes the "permitted loss rate" measurable. See [Timeout and Safe Retry](../../../02-core-concepts/06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md).

Because samples are keyed by (series, timestamp), retried duplicates are idempotent; a retried batch that partially succeeded is harmless. Samples older than the head window are rejected as out-of-bounds, which caps how late data can arrive.

## 6. Pressure: one tenant explodes cardinality

### Scenario

A team adds `user_id` as a label to a request counter. 2M users × 20 endpoints × 5 status codes = 200M new series, doubling the whole system's head memory within one deployment. Every ingester OOMs, which is a regional outage for all 1,000 tenants.

### Minimal mechanism: limits at the distributor and the ingester

| Limit | Where | On violation |
|---|---|---|
| Ingestion rate (samples/s) and burst per tenant | Distributor | `429`, agent backs off (a token bucket; the [Rate Limiter case](../04-rate-limiter/README.md) covers the mechanism) |
| Max active series per tenant (global, divided across ingesters) | Ingester | Reject **new** series; existing series keep flowing |
| Max series per metric name | Ingester | Reject new series for that metric only |
| Label count, name/value length, charset | Distributor | Reject sample |

Rejecting new series rather than dropping existing ones keeps the tenant's existing dashboards and alerts working while their bad deployment fails loudly (a metric `discarded_samples{reason="per_metric_series_limit"}` is exported per tenant).

**Shuffle sharding**: each tenant's series go to a deterministic subset of, say, 15 of the 60 ingesters. A tenant that still overloads its subset only affects tenants sharing many of the same ingesters, and with 60 choose 15 subsets the chance two tenants share the same full set is negligible. The cost: smaller subsets give better isolation but uneven load.

Invariant protected: tenant A cannot exhaust tenant B's capacity ([invariant 4](README.md#5-core-invariants)). Details in [Cardinality Control and Query Limits](optional/optional-cardinality-control-and-query-limits.md).

## 7. Pressure: long-range dashboards are slow and expensive

### Why the current design fails

At raw resolution a 30-day panel over 10,000 series would touch about 1.7 billion samples. Only the latest 15 days of raw data are retained, so older windows require rollups. Dashboards refresh every 30 s for hundreds of viewers. Without changes, one popular dashboard is a self-inflicted outage.

### Mechanisms, in the order they should be added

1. **Query frontend** in front of queriers: splits a 30-day query into 1-day sub-queries executed in parallel, enforces per-tenant concurrency and max-samples-per-query limits, and queues fairly between tenants.
2. **Result cache** keyed by (tenant, query, step-aligned time range). Cache only finalized windows; invalidate results when late data or a corrected block changes the window. Hit rates for dashboards are high because the same panels refresh repeatedly. See [Cache Read Path](../../../05-general-design-patterns/01-cache-read-path/README.md).
3. **Downsampling**: the compactor writes 5-minute rollups (min, max, sum, count, last per bucket) for blocks older than ~2 days. The querier picks the resolution from the step: a 30-day panel at 1,000 pixels has a step of ~43 minutes, so 5-minute data is plenty. For a longer history, combine complete five-minute buckets into hourly ones before expiring the finer tier. Add sums and counts separately for weighted averages. For counter rates, preserve reset-aware increases and elapsed time; percentiles must come from rolled-up **histogram buckets**, never from averaging percentiles.
4. **Index caches** in the store gateway for postings lookups (which series match `service="cart"`).

```mermaid
flowchart TB
    U["Dashboard"] --> QF["Query Frontend"]
    QF -->|cached days| C[("Result cache")]
    QF -->|split by day| Q1["Querier"]
    Q1 -->|last ~2h| ING["Ingesters"]
    Q1 -->|older| SG["Store Gateway"]
    SG --> IC[("Index / chunk cache")]
    SG --> OS[("Object storage: raw 15 d + 5m rollups 13 mo")]
```

Partial results: if an ingester replica set cannot answer (two of three replicas down for some series), the query returns data flagged `partial: true` with a warning. A dashboard showing a dip that is really missing data is a classic incident amplifier; the flag must be visible.

Alternative considered: pre-computed **recording rules** (store `sum by (service)(rate(...))` as its own series). Cheap at read time and perfect for heavy, stable panels; costs extra series and only works for queries known in advance. Use both.

## 8. Pressure: alerts must fire within 30 seconds, independent of dashboard load

### Why the current design fails

If alert rules run as ordinary queries through the query frontend, a heavy dashboard burst delays alert evaluation, exactly during an incident when everyone opens dashboards.

### Minimal mechanism: a separate rule evaluation path and an HA alert manager

- **Rule evaluator** workers split rule groups and query ingesters directly every 15 s with their own capacity. For an immediate rule, allow about 1 s for ingestion and up to 15 s until evaluation, leaving about 14 s of the 30 s sample-to-alert target for evaluation and delivery to the alert manager. The wait for the next scrape precedes the sample timestamp; an intentional `for` interval and notification grouping add separate delays. Rules spanning older data use a separate pool to read the store gateway.
- **Alert state machine**: `inactive → pending` when the expression first returns a result; `pending → firing` after the `for` duration holds; `firing → resolved` when it stops. Alert state is persisted (as a series or a small store) so an evaluator restart does not re-page or forget pending timers.
For example, if a `for: 5m` condition first enters pending at 12:00 and stays true, it qualifies at 12:05. Measure evaluation delay after qualification separately from the intentional five-minute wait. If a notification times out, retry with the same group and notification interval as the deduplication key; duplicate delivery is still possible.

- **Alert manager** receives firing alerts, then:
  - **groups** by labels such as `cluster, alertname` so 300 pods failing produce one page, not 300;
  - **deduplicates**: evaluators re-send firing alerts every interval; the manager notifies once per group per `repeat_interval`;
  - **silences** and **inhibits** (a `cluster down` alert suppresses its dependent alerts).
- Alert manager runs as 3 replicas that gossip notification logs. Every evaluator sends to all replicas; each replica waits a position-dependent delay before notifying and checks the shared log. If replicas cannot share their logs, let each reachable replica notify rather than wait for agreement. This favors duplicates over missed alerts, but cannot guarantee delivery through a failed notification provider. See [Notification System](../07-notification-system/README.md).

```mermaid
stateDiagram-v2
    [*] --> Inactive
    Inactive --> Pending: expr true
    Pending --> Inactive: expr false before for
    Pending --> Firing: true for the full for duration
    Firing --> Resolved: expr false
    Resolved --> Inactive
```

The [notification target](README.md#5-core-invariants) is one send per group, route and repeat interval under normal conditions. A partition may produce duplicates. See [Message Idempotency, Deduplication and Out-of-Order](../../../02-core-concepts/06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md).

Absent-data alerts: an alert on `rate(errors) > x` silently stops firing if the service stops reporting. Critical services also get `absent(up{job="checkout"})` or `up == 0` alerts.

## 9. Pressure: the monitoring system itself fails

### Why internal monitoring is not enough

If the ingest path is down, every alert evaluated from that data is silent. "No alerts" looks exactly like "all is well".

### Minimal mechanism: dead-man switch on an independent path

1. An **always-firing watchdog** checks the alert path, not ingestion: evaluator → alert manager → an external heartbeat receiver.
2. The external receiver, hosted outside this region and outside this platform, pages if it does not receive the heartbeat for 2 minutes. The watchdog's route uses a repeat interval well under that (for example 1 minute); with a default multi-hour repeat interval the heartbeat would be re-sent too rarely to work.
3. A small, independent **meta-monitoring** stack (a single TSDB in another failure domain) scrapes the platform's own metrics: ingestion lag, WAL replay, discarded samples, query errors, ring health.
4. Synthetic probes write a known sample and read it back every minute, measuring end-to-end freshness from outside.

This satisfies [invariant 7](README.md#5-core-invariants) and the "detect failure within 2 minutes" requirement. The cost is small but it must be owned: an unmonitored dead-man receiver is the same problem one level up. See [Recovery Drill, Observability and Case Studies](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/04-recovery-drill-observability-and-case-studies.md).

## 10. Critical failures and their visible results

| Failure | User-visible result | Recovery |
|---|---|---|
| One ingester crash | No loss, no write errors (quorum 2/3); queries merge remaining replicas | WAL replay, rejoin ring |
| Two durable copies lost before upload | A sample acknowledged by just those two replicas can be lost. Exposure depends on upload lag and placement. | Report gaps, mark partial results and compare measured loss against the target. |
| Distributor overload / regional ingest outage | Agents get 5xx/429, buffer on disk, data arrives late; alerts may fire late | Backpressure; agents drain at a capped rate to avoid a thundering herd |
| Object storage outage | Recent 2 h still queryable from ingesters; ingesters retain blocks and WAL longer (disk headroom needed) | Upload retries; disk alert well before full |
| Compactor stuck | Queries slow down (many small blocks), retention not enforced, rollups missing | Compactor lag is a monitored metric with its own alert |
| Alert manager partition | Possible duplicate pages | Accepted by design |

General patterns: [Failure Model, Timeout and Overload Protection](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/01-failure-model-timeout-and-overload-protection.md).

## 11. Trade-offs and where to stop

| Decision | Chosen | Rejected and why |
|---|---|---|
| Consistency | Quorum write, best-effort merge read, partial flag | Waiting for all replicas would delay writes behind the slowest one |
| Shard key | Series hash with per-tenant shuffle subsets | Pure tenant sharding cannot hold large tenants |
| Durability | RF3 in memory + WAL, then object storage | A replicated log in front doubles infrastructure for this use |
| Retention | Raw 15 d, 5-minute rollups 13 mo | Keeping raw 13 mo would be ~510 TB (26× the 15-day raw tier, ~2× raw + rollups) and makes long-range queries read 20× more points |
| Alerting | Separate evaluation path, duplicate-tolerant HA manager | Shared query path risks silence during incidents |

Stop here when: one region holds the load, tenants are isolated, last-hour dashboards meet 2 s, alerts meet 30 s and an outside signal watches the platform. Global query views, logs/traces correlation and streaming pre-aggregation are reopened only on real signals listed in the [Parking Lot](PARKING-LOT.md).

Validation signals to state in an interview: end-to-end freshness from the synthetic probe, discarded-sample rate by reason and tenant, ingester memory per series, query P99 by range bucket, alert evaluation lag, dead-man heartbeat age.
