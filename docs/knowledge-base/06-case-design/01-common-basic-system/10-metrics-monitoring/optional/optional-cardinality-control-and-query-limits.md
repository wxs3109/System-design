# Optional: Cardinality Control and Query Limits

Compare [ingestion and cardinality limits](../01-metrics-monitoring-progressive-design-mainline.md#6-pressure-one-tenant-explodes-cardinality) with [long-range query controls](../01-metrics-monitoring-progressive-design-mainline.md#7-pressure-long-range-dashboards-are-slow-and-expensive).

## 1. Where cardinality comes from

| Source | Example | Control |
|---|---|---|
| Unbounded label values | `user_id`, `request_id`, raw URL path, error message text | Reject at the distributor by policy; instrument with route templates instead of raw paths |
| Churn | `pod` label changes on every deploy; 2,000 pods × 10 deploys/day | Series expire from the head after 2 h idle; churn is billed by "series created per hour" |
| Combinatorial labels | `service × endpoint × method × code × region × version` | Per-metric series limit; drop labels with relabeling at the agent |
| Histograms | each bucket is a series; 20 buckets × labels | Fewer buckets, or native/sparse histogram encodings where supported |

## 2. Limit enforcement

- **Distributor**: rate and burst (token bucket per tenant), label count and length, invalid names. Cheap, stateless, rejects early.
- **Ingester**: active-series limits, because only the ingester knows whether a series already exists. A tenant's global limit is divided by the number of ingesters in its shuffle shard, adjusted by replication; this is approximate, so the limit is a little soft near the edge.
- Rejection reason is exported per tenant (`discarded_samples_total{reason}`) so the tenant can see why.

## 3. Finding the culprit

Ingesters can report top-N metric names by series count per tenant; a periodic job computes label-value cardinality per metric from the block index. Alert the tenant when growth rate, not only absolute count, spikes.

## 4. Query cost limits

| Limit | Prevents |
|---|---|
| Max series fetched per query | `{__name__=~".+"}` scans |
| Max samples processed per query | 30-day raw scans |
| Max query range and min step | Fine-step queries over months |
| Per-tenant concurrent queries, fair queue in the frontend | One tenant starving others |
| Query timeout (for example 2 min) | Runaway queries holding queriers |

A query that hits a limit fails with an explicit error naming the limit, rather than returning silently truncated data.

## 5. Isolation of the alert path

Rule evaluation has its own querier pool and its own limits. A tenant's expensive dashboard cannot delay another tenant's alerts, and a tenant's expensive rule is flagged by its evaluation duration exceeding the interval (missed evaluations are counted).
