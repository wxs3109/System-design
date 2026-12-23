# Online and analytical data

An order confirmation and a monthly revenue report use related facts but need different access paths. **Keep transactions fast and predictable while allowing analytical queries to scan and aggregate history.**

## OLTP and OLAP workloads

| Dimension | Online transaction processing (OLTP) | Online analytical processing (OLAP) |
|---|---|---|
| Operations | Create an order, update a post, read a profile | Summarize revenue, analyze a funnel, compute features |
| Data per request | A few rows or one bounded aggregate | Many rows or historical partitions, often selected columns |
| Latency target | Typically milliseconds to a few seconds | Seconds to minutes or longer, depending on the use case |
| Concurrency | Many short requests | Often fewer, more resource-intensive queries |
| Writes | Small transactions | Bulk loads, streamed appends or periodic merges |
| Correctness | Current state and transaction invariants | Complete inputs, consistent definitions and explicit time windows |

A large report can compete with checkouts for CPU, memory, I/O and connections on the primary database. The effect may appear in transaction tail latency before average throughput changes.

## Row versus column storage

Row-oriented storage groups a record's fields, often reducing work for a point lookup or short update. Columnar storage groups values of a field, allowing a report to scan and compress just the columns it needs. Neither layout guarantees performance without suitable partitioning, indexes and workload measurements.

## Warehouse, data lake and lakehouse

| Form | Good fit | Trade-off | Examples |
|---|---|---|---|
| Data warehouse | Governed tables and repeatable reporting | Loading and modeling take work, especially as formats change. | Snowflake, BigQuery, Redshift, Fabric Warehouse |
| Data lake | Retaining raw files in multiple formats | Files alone provide neither transactional updates nor query governance. | Files on S3, ADLS or GCS |
| Lakehouse | Managed tables, versions and queries over object storage | Guarantees depend on the table format, engine and catalog working together. | Delta Lake, Apache Iceberg, Fabric Lakehouse |

Compare query concurrency, data volume, freshness, update patterns, governance and cost before choosing.

## Which data is authoritative?

- **Current state:** the order service owns order status and the post service owns visibility.
- **Business events:** records such as `OrderPaid` and `VideoPlayed` describe occurrences. Specify the producer, event identity and schema version.
- **Analytical models:** daily activity, revenue summaries and recommendation features usually derive from retained inputs.

The contract determines authority, not the storage platform. An approved settlement ledger may be authoritative while its monthly statements remain derived.

## Measurable freshness targets

Record event time and ingestion time separately. Set a deadline for query visibility, a lateness window and a correction policy. Define how backfills replace or deduplicate a partition, which batch a dashboard displays and when source corrections and deletions must appear.

For example, target 99% of paid orders on the operations dashboard within five minutes of payment and 99.9% within thirty minutes. Close the financial report the next day and publish versioned revisions for later arrivals. These targets are more useful than “real time.”

## Isolating the transaction path

```mermaid
flowchart TD
  A[Client] -->|1 Submit| B[Order service]
  B -->|2 Commit| C[Primary database]
  B -->|3 Confirm| A
  C -.->|Committed changes| D[Analytics store]
  E[Report] -->|Scan history| D
```

Confirm the transaction after its durable commit, without waiting for report ingestion. A [batch or streaming pipeline](../../05-general-design-patterns/07-batch-and-streaming-data-pipeline/README.md) delivers committed changes independently.

- Define versioned event semantics. A row change alone may not explain the business action.
- Organize analytical data by common predicates such as tenant and date.
- Carry authorization, personal data protections, retention and deletion requirements into every copy.
- Treat results sent back to the online service as versioned inputs with expiration rules.

## When to separate analytics infrastructure

For small, bounded reports, try a summary table, scheduled export or read replica first. Consider separate analytical storage and compute when scans harm transaction latency, history exceeds economical online retention, several sources must be joined, or reporting needs independent scaling and deployment.

## Case: multi-tenant data platform

The [multi-tenant data platform](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md) separates three workloads:

| Workload | Data | Typical operations |
|---|---|---|
| Control plane | Tenants, workspaces, items, operations, permissions, capacity settings | Short transactions, lists and status changes |
| User data plane | Files, tables, snapshots and commit metadata | Large reads, writes and computation |
| Operational analytics | Usage, audit events, job metrics and reports | Historical scans, aggregation and capacity trends |

A daily usage report can inform capacity planning. It is too stale to authorize access or atomically reserve quota. Use the authoritative policy and quota records for those decisions.

## OLTP/OLAP pitfalls and review

A file collection is not automatically a queryable data platform. A stream is not automatically fresh or complete. Decide whether the problem is query latency, data freshness or inconsistent definitions before adding infrastructure. Agree on the meaning of metrics such as `active_user` and `revenue` and the time window each uses.

- [ ] Separate transaction latency targets from report freshness targets.
- [ ] Verify that transactions can complete during an analytics outage.
- [ ] Identify authoritative records, events and derived results.
- [ ] Define late arrivals, corrections, backfills and deduplication.
- [ ] Check resource isolation under a large report scan.
- [ ] Propagate tenant boundaries, permissions, retention and deletion requirements.
- [ ] Justify the [storage choice](../03-storage-type-and-selection/README.md#transactional-and-analytical-storage) against the workload.

### Related topics

See [event streaming platforms](../../04-Infrastructure-Components/07-event-streaming-platforms/README.md) for stream contracts and [data pipelines](../../05-general-design-patterns/07-batch-and-streaming-data-pipeline/README.md) for change capture, checkpoints and backfills.
