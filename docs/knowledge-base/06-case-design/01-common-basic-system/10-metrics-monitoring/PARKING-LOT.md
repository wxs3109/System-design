# Metrics Monitoring: Parking Lot

These topics are not needed to complete the case. Reopen one only when its signal appears.

## 1. Global multi-region view

Reopen when: operators need one query across regions, or a region failure must not lose its dashboards.

Then decide: region-local ingest with query federation (cheap, slow and partial when a region is down) versus shipping rollups to a global store (fast, costs cross-region egress and adds lag). Alerting should stay region-local so a region can alert on itself during a partition. See [Cell and Multi-Region Topology](../../../05-general-design-patterns/09-cell-and-multi-region-topology/README.md).

## 2. Streaming pre-aggregation

Reopen when: a few heavy aggregations dominate query cost even with recording rules, or raw cardinality must be dropped at ingest.

Then add a log (for example Kafka) after the distributor and a streaming aggregator that emits aggregated series; accept the extra cluster and the late-data handling with Watermarks. See [Batch and Streaming Data Pipeline](../../../05-general-design-patterns/07-batch-and-streaming-data-pipeline/README.md).

## 3. Logs and traces

Reopen when: correlation between metrics, logs and traces becomes a requirement. Different stores; share labels (`service`, `cluster`) and exemplars (trace IDs attached to histogram buckets) for navigation.

## 4. Anomaly detection and SLO product

Reopen when: static thresholds produce too many false pages. Start with multi-window burn-rate alerts on SLOs before any ML.

## 5. Full product governance

Dashboard versioning, RBAC on rules, cost attribution and chargeback per tenant, on-call scheduling and escalation policies. These are product features, not architecture drivers.

## 6. Reopening rule

A topic enters the main line only if it changes the architecture, an invariant, the dominant capacity or the failure semantics, and you can name the scenario that fails without it.
