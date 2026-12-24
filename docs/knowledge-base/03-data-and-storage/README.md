# Data and storage

**How should the system organize, query and store data?** Start with the [load estimates](../01-Back-of-the-Envelope/README.md) and [correctness constraints](../02-core-concepts/README.md). Turn them into records, queries, storage decisions and lifecycle rules.

## Learning sequence

Work through the first five topics in order. Then choose the remaining topics according to your case.

| Topic | Design question |
|---|---|
| [Data design process](00-data-design-process/README.md) | How does an operation translate into a data contract? |
| [Inventory and access patterns](01-data-inventory-source-of-truth-and-access-pattern/README.md) | Which copy is authoritative and how is it used? |
| [Data models, primary keys and schemas](02-data-model-primary-key-and-schema/README.md) | Which objects have independent identities and which changes must commit together? |
| [Storage selection](03-storage-type-and-selection/README.md) | Which storage capabilities match these requirements? |
| [Indexes and query paths](04-index-and-query-path/README.md) | How many rows does a query read to return one page? |
| [Sources of truth and derived views](05-source-of-truth-and-derived-view/README.md) | Which copies can lag or be rebuilt? |
| [Large objects](06-large-object-and-object-storage/README.md) | How do metadata and content versions stay consistent? |
| [Online and analytical data](07-online-data-and-analytical-data/README.md) | How do reports avoid interfering with transactions? |
| [Multi-tenant data layout](08-multi-tenant-data-layout/README.md) | How does tenant scope affect keys, queries, placement and deletion? |
| [Schema evolution and data lifecycle](09-schema-evolution-and-data-life-cycle/README.md) | How can old and new versions coexist safely? |
| [Specialized indexes](10-specialized-indexes/README.md) | How are prefix, ranking and nearby queries answered without reading every match? |

## Data design deliverables

1. **Inventory:** describe each object, purpose, owner, authority, size, growth and retention period.
2. **Access patterns:** record predicates, sorting, pagination, frequency, latency and result size.
3. **Storage decisions:** identify required capabilities, candidate stores and accepted limitations.
4. **Schema and index sketch:** show primary keys, business uniqueness, references, indexes and derived copies.

## Index and storage vocabulary

| Term | Design implication |
|---|---|
| B-tree or B+ tree | Ordered indexes support point and range queries but increase write costs. |
| Hash index | Exact lookups do not imply support for ordered scans. |
| Inverted index | A derived mapping from terms to documents enables full-text search. |
| Log-structured merge tree | A storage organization that can favor sustained writes but adds compaction work and may amplify reads. |

These are starting points, not throughput guarantees. Verify the actual access path and measure it with representative data.

## Practice by case

- [News Feed](../06-case-design/02-specific-application-system/03-news-feed/README.md): distinguish authoritative posts and follows from timelines and search results.
- [Ticket booking](../06-case-design/02-specific-application-system/08-ticket-booking/README.md): identify the transaction boundary for inventory, reservations and payment references.
- [Video streaming](../06-case-design/02-specific-application-system/05-video-streaming/README.md): separate metadata, source bytes, renditions and playback events.
- [Multi-tenant data platform](../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md): scope items, operations, artifacts and audit records to a tenant.

For each case, explain one write, one read and one recovery. Use [infrastructure components](../04-Infrastructure-Components/README.md) to check individual capabilities and [design patterns](../05-general-design-patterns/README.md) to connect them. For storage internals, try the [infrastructure cases](../06-case-design/01-common-basic-system/README.md).
