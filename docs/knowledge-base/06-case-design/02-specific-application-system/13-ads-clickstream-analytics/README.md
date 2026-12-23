# Designing ads and clickstream analytics

## Case portrait

| Dimensions | Focus |
|---|---|
| Primary Archetype | Write-heavy Stream Analytics |
| Core invariants | Bill each event at most once. Preserve traceability to eligible source events and rebuild aggregates by replay or backfill. |
| Quality attribute priority | Ingestion Durability → Analytical Correctness → Freshness |
| Traffic / Data Shape | Extremely high Write Throughput, Append-only Event, Duplicate, Late / Out-of-order Event and multidimensional aggregation |
| Failure strategy | Dashboard can be temporarily stale; original events are persisted first; consumers can replay; billing results need to be settled after reconciliation |
| Security Boundaries | User Behavior Privacy, Consent, Data Retention, Advertiser Isolation, Fraud and Event Forgery |
| Key Patterns | Event Stream, Partitioning, Deduplication, Window, Watermark, Stream / Batch Processing, Reconciliation |

## Functional boundaries

- Receive Impression, Click and Conversion Events.
- Provides minute-level real-time metrics, historical reporting, and verifiable aggregations for billing.
- Ad Serving, bidding and the full recommendation model are not included in the Basic version.

## Service targets and sizing assumptions

- Peak ingestion 5,000,000 Event/s; Raw Events accepted can be replayed during the retention period.
- Make 95% of real-time metrics queryable within 2 minutes of event time. Publish versioned corrections when late data arrives.
- Dashboard allows minute-level staleness; billing results must wait for the closing window and complete deduplication, Backfill, and Reconciliation.
- Same `event_id` duplicate arrivals cannot be billed again; deletion, Consent and PII retention rules must be propagated to Raw and Derived Data.

## End-to-end request flow

1. Send each event with `event_id`, `event_time` and the dimensions needed for reporting.
2. Validate identity, consent, schema, size and producer quota at ingestion.
3. Partition by a stable key and persist accepted events before acknowledging them.
4. Deduplicate and aggregate by event-time window. Publish provisional dashboard counts.
5. Retain permitted raw events for replay. Process late arrivals and backfill affected windows with a new result version.
6. Serve dashboard queries from the latest published aggregates and expose freshness.
7. Close billing windows separately. Reconcile billable events and record auditable settlement entries so replay cannot charge twice.

## Core topics

- `event_id`, Event Time, Ingestion Time, Processing Time and Schema Version.
- Partition Key, Ordering Boundary, Consumer Lag and Backpressure.
- Deduplication and Idempotent Aggregate under At-least-once Delivery.
- Tumbling / Sliding Window, Watermark, Allowed Lateness and Correction Event.
- How to merge streaming results with batch backfills without causing artificial metric jumps or duplicate billing.
- Raw Event Retention, PII, Consent, Delete Request, Fraud Detection and Tenant Isolation.

## Essential data and ownership

| Data | Roles | Typical Storage |
|---|---|---|
| Raw Event | Replayable authoritative input | Event Stream + Object Storage |
| Dedup State | Determine whether the Event has been processed | Stateful Stream Store |
| Realtime Aggregate | Minute-level Derived Data | Key-value / Analytical Store |
| Batch Aggregate | Calibration results after processing Late Event | Data Warehouse / Lakehouse |
| Billing Record | Auditable settlement facts | Relational Ledger Store |
| Schema / Consent Metadata | Validation and Governance Rules | Metadata Store |

## Key trade-offs

- Longer Allowed Lateness improves final accuracy, but delays closing and increases state capacity.
- Exactly-once end-to-end commitments are usually expensive; more realistic are At-least-once, Stable Event ID, Idempotent Sink and Reconciliation.
- High-dimensional real-time aggregation improves the query experience, but will cause State Explosion and High Cardinality costs.
- Keeping Raw Events for a longer period of time facilitates recalculation and also increases cost, privacy and compliance risks.

## Interview questions

- Copies of one event arrive in three windows. How do you prevent duplicate billing?
- Which report and Billing Period should be modified by the Conversion arriving two days later?
- After a Stream Processor Bug persists for an hour, how can I backfill and safely replace the wrong results?

## Design exercises in order

1. Event Contract, Ingestion, Partition and Raw Storage;
2. Consumer, Deduplication, Window and Watermark;
3. Serving Store, real-time query and High Cardinality;
4. Batch Backfill, Result Version and Traffic Cutover;
5. Billing, Fraud, Privacy, Reconciliation and Recovery.
