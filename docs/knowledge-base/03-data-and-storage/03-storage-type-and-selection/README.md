# Choosing storage by access pattern

Start with **data shape, access patterns and correctness requirements**. “SQL or NoSQL?” is too broad. A category does not tell you whether a particular store supports the required transactions, indexes or failure behavior.

## Requirements before products

Use the [data inventory and access patterns](../01-data-inventory-source-of-truth-and-access-pattern/README.md) to document:

| Dimension | What to establish |
|---|---|
| Role | Entity, event, blob or rebuildable view |
| Reads | Point lookup, range, search, spatial query, traversal or aggregation |
| Writes | Insert, replace, patch, conditional update or append |
| Correctness | Uniqueness rules, atomic changes and concurrent writers |
| Scale | Peak QPS, record size, growth, retained bytes and hot fraction |
| Latency and freshness | How long callers can wait and how old results may be |
| Lifecycle | Retention, export, deletion, archiving and rebuilding |
| Operations | Skills, regions, compliance, quotas, cost and hosting |

For example, a post needs lookup by ID and stable pagination by author, creation time and ID. The store must enforce uniqueness of creation requests and update content and visibility atomically. Compare candidates against those requirements.

## Shortlisting storage types

| Dominant requirement | Starting point | Check before choosing | Example products |
|---|---|---|---|
| Multi-row transactions and constraints | Relational database | Transaction scope and scaling limits | PostgreSQL, MySQL, SQL Server |
| Lookup by complete key | Key-value store | Non-key access paths | DynamoDB, Azure Cosmos DB (selected APIs), Redis |
| Bounded nested objects | Document store | Schema compatibility and size limits | MongoDB |
| Ordered ranges under known keys | Wide-column store | Partition skew and ad hoc queries | Cassandra, ScyllaDB, Bigtable |
| Keyword relevance | Search engine | Index lag and access checks | Elasticsearch, OpenSearch |
| Frequent multi-hop traversal | Graph database | Traversal cost at high-degree nodes | Neo4j |
| Measurements over time | Time-series store | Label cardinality and retention | InfluxDB, Prometheus, TimescaleDB |
| Large immutable bytes | Object storage | Version and range semantics | Amazon S3, Azure Blob Storage, Google Cloud Storage |
| Shared mounts and directories | File storage | File update and locking semantics | Amazon EFS, Azure Files |
| Historical scans and aggregation | Analytical storage | Ingestion lag and resource isolation | Snowflake, BigQuery, Redshift, Fabric Warehouse |

These examples are starting points. Guarantees vary by product, API and configuration.

## Relational databases

Start here when operations need unique keys, foreign keys, check constraints, joins or transactions across related rows. Booking is a good example: preventing two active reservations for the same seat matters more than the product label.

An ordered index can support point lookups and bounded ranges. Large joins and transactions still cost resources, and every extra index adds storage and write work. A relational model does not imply one machine. Verify constraint and transaction scope across partitions, connection limits, online schema changes, failover behavior and recovery.

## Key-value stores

A complete key identifies a value. Sessions, configuration records and counters can fit this pattern if the store supports the required updates. Check whether a change rewrites the full value, whether conditional updates are atomic, and whether batches span a transaction. Large values can dominate network traffic.

Do not assume efficient joins, arbitrary filters or ad hoc aggregation. Non-key queries may need secondary indexes or derived views. A persistent cache is not automatically a source of truth: verify what survives acknowledgment, failure and recovery.

## Document stores

A bounded document works well when related fields are usually read and written together. Catalog entries can have different optional attributes by category. Keep inventory, pricing and orders separate if their lifecycles or concurrency needs differ.

Flexible schemas still require compatibility rules. Unbounded arrays increase read cost and update contention. Verify field indexes, uniqueness and cross-document transaction support. See [embedding versus references](../02-data-model-primary-key-and-schema/03-data-organization-and-schema-contract.md#embedding-versus-references).

## Wide-column stores

For sustained writes and predictable ranges, design the layout around a partition key and ordered fields. A typical query identifies one partition and reads a limited page in order. Check what happens to the busiest partition and whether new filters would require broad scans.

Different query directions may require separate layouts. Name the authoritative record and define how to rebuild the others. Verify secondary indexes, aggregation, batching and atomicity rather than assuming they work across partitions. See [partitioning and hotspots](../../02-core-concepts/08-partition-sharding-and-hotspot/README.md).

## Search engines

An inverted index maps terms to documents. It can support tokenization, relevance ranking, filtering and log search. For post search:

1. Commit the post to its authoritative database.
2. Build or update a versioned search document from the committed change.
3. Retrieve ranked candidate post IDs for a query.
4. Check current visibility, deletion and permissions before returning results.

Set a target for indexing delay and plan for mapping changes that require rebuilding. Search results do not authorize access or establish current inventory. See [derived read models](../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md).

## Graph databases

Consider a graph database when frequent queries traverse several edges, filter paths or explain relationships, as in permission inheritance. “Who follows me?” and “Whom do I follow?” each require only one hop. Two ordered indexes may suffice. Infrequent historical traversals may fit an analytical workload instead.

## Time-series stores

Metrics and device telemetry often arrive as timestamped measurements. Typical queries filter by labels and time range, aggregate into windows and downsample older data. Verify label cardinality, late arrivals, query window limits and separate retention periods for raw and aggregate data. An order with a creation timestamp is not necessarily a time series: the access pattern decides.

## Object storage versus file storage

| Location | Video example |
|---|---|
| Metadata database | `video_id`, `owner_id`, `state`, `object_key`, `object_version`, `size`, `checksum` |
| Object storage | Original video bytes and derived rendition files |

Use [object storage](../06-large-object-and-object-storage/README.md) when clients transfer large objects by key or byte range. Keep queryable metadata in the database. If an application needs shared mounts, directories, random writes or file locking, evaluate file storage and verify the exact semantics.

## Transactional and analytical storage

Online transactions typically touch a few records per request. Reports may scan years of history but read only a few columns. A columnar warehouse or an analytical engine over lake data can skip irrelevant columns and aggregate the rest in batches.

Keep unbounded analytical queries from competing with online requests for connections, CPU, and I/O. See [Online and Analytical Data](../07-online-data-and-analytical-data/) for what to copy. The [data pipeline](../../05-general-design-patterns/07-batch-and-streaming-data-pipeline/) can extract data and transform it before loading (ETL) or load it first and transform it in the target store (ELT).

## When to add another store

1. Identify a frequent query the current store cannot support economically.
2. Test a better index, bounded denormalization or an offline query first.
3. Name the authoritative source and the owner of the new copy.
4. Define freshness, deletion, rebuilding and verification requirements.
5. Budget for deployment, monitoring and schema evolution.

For example, relevance-ranked full-text search may justify an index separate from the post database if the existing query path cannot meet the target.

## Storage contract verification

| Verification items | Conclusions to record |
|---|---|
| API and query | Which keys, filtering, sorting, paging and batch operations are supported |
| Atomic boundaries | Single record, single key range, or multi-record transaction |
| Constraints | Unique keys, conditional updates, foreign keys, or application-side checking capabilities |
| Index | Type, quantity, online build, size and write cost |
| Data Limits | Maximum record size, request size, partition size, result count and retention period |
| Visible Behavior | What the client sees during read-after-write, timeouts, and failovers |
| Lifecycle | Time to live (TTL): how long before a record expires. Check when expired data is actually deleted, as well as backup, recovery, export, and data residency. |
| Capacity costs | Peak read and write, storage, network and backend maintenance costs |
| Operations | Scaling, upgrades, monitoring, quotas, SLAs and team responsibilities |

A CAP label cannot tell the caller what happens after a timeout or failover. Record the observable behavior of each operation.

## Storage choices by case

### News Feed

| Data | Access Patterns | Common Starting Points |
|---|---|---|
| Post authoritative record | Lookup by ID, pagination by author, editing and deletion | Relational database or document store |
| Follow relationship | One-hop ordered reading in both directions | Relational database or key-value store with forward and reverse indexes |
| Timeline | Read the latest page by viewer and sort key | Key-value or wide-column layout |
| Text search | Keywords and relevance | Derived search index |

A single relational database can serve the first three paths initially. Split them only when measurements show a capacity or latency problem.

### YouTube

| Data | Access Patterns | Common Starting Points |
|---|---|---|
| Video metadata | Query by ID, owner, and status | Relational database or document store |
| Original video and transcoded files | Large object upload, range reading, life cycle | Object storage |
| Title and description search | Full text and relevance | Derived search index |
| Playback events and reports | High-volume appends, historical aggregation | Event log and analytical storage |

### Booking

Start with a relational database when inventory and reservations require conditional updates, uniqueness and multi-row transactions. A search or spatial index can suggest hotels, but confirm price and availability with the authoritative services before booking.

## Storage selection pitfalls

Popularity does not establish a guarantee. Neither “relational databases cannot scale” nor “NoSQL needs no schema” is a valid shortcut. Compare the simplest viable design with the cost of adding a store, then test latency and throughput against representative data and skew.

## Interview decision sequence

1. Identify authoritative records and derived copies.
2. List two to four important access patterns.
3. Specify the required correctness guarantees.
4. Choose the simplest storage type that meets them.
5. Describe one limitation and the measurement that would justify a change.
6. For another store, explain who owns each fact, how fresh the copy must be and how to rebuild it.
