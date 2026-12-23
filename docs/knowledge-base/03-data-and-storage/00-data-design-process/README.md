# Data design process

Start with an operation, not a database name. The design is ready to test once you can trace a request through the records it changes and the queries that expose those changes.

1. List the actions users and background jobs perform.
2. Identify the records each action owns or derives.
3. Specify how callers locate, order and page through results.
4. Apply scale, correctness and retention constraints.
5. Sketch the schema, keys and indexes.
6. Choose storage with the required guarantees.
7. Trace how derived copies change, expire and recover.

## Load and correctness inputs

Bring the [load assumptions](../../01-Back-of-the-Envelope/README.md#load-assumptions-to-carry-into-the-design) into the design: average and peak reads and writes per second, typical and high-percentile object sizes, daily growth, retention, working set and result sizes.

Use [core concepts](../../02-core-concepts/README.md) to specify which writes must commit together, how stale reads may be, when to reject conflicting operations during a partition, what can run asynchronously and which state must survive failure. For example, to prevent overselling, model seat ownership so that the store can atomically claim a seat only if it is available.

## From user action to atomic commit

| Property | Question | Publishing a post |
|---|---|---|
| Action | What does the user want? | Publish a post |
| Input | What identifies the operation? | Authenticated author, content and idempotency key |
| Write | Which authoritative record changes? | Insert a `Post` row |
| Response | What returns immediately? | `post_id`, creation time and status |
| Atomic transaction boundary | Which changes must commit or roll back together? | Insert the `Post` and `Outbox` rows in one transaction |
| Derived results | What can appear later? | Search document and timeline entries |
| Failure | What can the caller observe? | Success, rejection or unknown outcome after a timeout |

Sharing a database does not guarantee atomicity. Committing the rows separately would still allow a crash after saving the post but before recording the event.

## Data inventory and authority

For each record, name its owner, stable ID, uniqueness rules, size, growth, retention and recovery source. Authority identifies which version resolves a conflict, not how many physical copies exist.

| Data | Role | Source or recovery method |
|---|---|---|
| Post | Entity | The post service owns the authoritative row. Rebuild timelines and search documents from it. |
| Original video | Source blob | Protect the original bytes. A thumbnail cannot restore them. |
| Transcoded video | Derived blob | Regenerate from a retained source version and encoding specification. |
| Playback | Event | Preserve the recorded event and its identity. |
| Play count | Derived view | Reaggregate retained playback events under the counting rules. |

## Access patterns for core requests

Record the operation, equality and range predicates, sort order, tie-breaker, result size, pagination, latency target, freshness and atomic scope. Bring in the [peak rate for each path](../../01-Back-of-the-Envelope/02-qps-and-peak-traffic-estimation.md#calculate-different-paths-separately).

For example, a chronological home feed has this contract:

- **Input:** authenticated viewer, cursor and page size capped at 20.
- **Filter:** exclude deleted posts and check current visibility for the viewer.
- **Order:** newest `created_at` first, then descending `post_id` to break ties.
- **Result:** up to 20 lightweight entries within the online latency budget.
- **Freshness:** new entries may lag briefly. A stale timeline must never override access revocation.

## Correctness, performance and lifecycle constraints

### Correctness constraints

For example:

- The same idempotency key for one author can only create one post;
- A seat can only have one valid reservation for the same event;
- An item name must be unique within its workspace. Two workspaces in the same tenant may reuse a name;
- Users whose permissions have been revoked cannot continue to access the resource simply because the search index is older.

Enforce these constraints with primary keys, unique keys, conditional updates, or permission checks. For concurrent writes, see [Concurrency Control and Distributed Transactions](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/).

### Performance constraints

For example:

- A home feed request should not scan the entire history of every author the viewer follows;
- A username lookup should match at most one account. This is **high selectivity**: the filter leaves very few candidates. A filter such as `active = true` has low selectivity if most accounts are active. Check how many rows the [query actually scans](../04-index-and-query-path/README.md#selectivity-and-scan-volume);
- Keep bulk video transfers off the application tier if they exhaust its bandwidth;
- Isolate report scans if they interfere with online transactions.

Estimate the number of records touched, then test latency on representative workloads. An index alone does not guarantee a response time.

### Life cycle constraints

For example:

- Assume this service retains orders for seven years;
- The search index can be rebuilt after being lost;
- After user deletion, blobs, indexes and analytical copies must be tracked and cleaned;
- Audit events cannot be overwritten by ordinary business updates.

Lifecycle affects whether data is kept separate and which stable IDs, versions, and deletion markers must be retained.

## Schema, keys and indexes

Identify objects with independent identities, fields that change together, business uniqueness rules and copies used only for display. For each frequent query, record its lookup key, sort order and pagination fields.

A minimal sketch is sufficient for architectural discussion:

```text
Post(
  post_id, author_id, content,
  idempotency_key, state, visibility, created_at, deleted_at
)

Unique: (author_id, idempotency_key)
Read path: (author_id, created_at DESC, post_id DESC)
```

The unique key protects retries. The ordered index supports one author's timeline.

## Storage selection

Match access patterns and correctness requirements to capabilities. Then compare candidate storage types against the estimated load and operational constraints.

| Requirement | Capability | Starting point |
|---|---|---|
| Orders, inventory, unique constraints | Transactions, conditional updates, flexible indexes | Relational databases |
| Read simple objects by ID | Point lookups, high throughput | Key-Value / Document |
| Text keyword search | Relevance, tokenization, inverted indexes | Search engine |
| Pictures and videos | Large objects, streaming upload and download, life cycle | Object storage |
| Large-scale historical aggregation | Column pruning, batch scanning, compute isolation | Analytical storage |

The suitability of a specific product also depends on deployment method, region, quota, team experience and cost. Product names are not the starting point for data design.

## Contracts for derived data

For every copy, identify the authority, freshness target and deletion or revocation policy. Specify the snapshot and changes needed for a rebuild, how to check completeness and how to handle mixed schema versions during cutover.

An outbox records the event to publish in the same transaction as the business change. Change data capture (CDC) tracks committed database changes, often by reading a log. Replay means reprocessing saved events from a known position. For how these fit together, see [Reliable Event Publishing](../../05-general-design-patterns/03-reliable-event-publishing-path/).

## Validate the main data paths

- **Write:** identify the deduplication key, authoritative record and transaction boundary. Trace the returned ID and version and list any deferred work.
- **Read:** identify the index, rows scanned per page and stable ordering. Check permissions, deletions and freshness. Define a fallback for missing derived data.
- **Delete and restore:** locate the authoritative deletion marker. Track cleanup of each copy and any retention exceptions. Verify counts, versions, references and checksums after recovery.

## Video upload data contract

| Decision | Result |
|---|---|
| Authoritative Video Object | `Video(video_id, owner_id, state, source_object_key, source_version, ...)` |
| Original file | Source object in object storage; the database stores its key, version, size and checksum |
| Transcoding results | Reconstructable derived object with `source_version` |
| Play event | Append an event for asynchronous reporting |
| Query path | Look up by `video_id`; paginate by owner, time and ID; search the derived index by title |
| Delete contract | Change authoritative status first, then track source objects, transcoded objects, index and analytical copy cleanup |

## Data design pitfalls and interview checklist

Choosing a product before defining operations can hide missing constraints. An entity diagram alone cannot predict scan volume. Adding speculative indexes incurs write costs immediately, and calling every copy authoritative leaves no way to resolve conflicts. “Eventually consistent” says nothing about when a revoked permission takes effect.

For a ten-minute walkthrough:

- [ ] List the core objects and events and name their owners and authoritative sources.
- [ ] Describe the busiest queries, including sort order, page size and rows scanned.
- [ ] Show where the schema enforces uniqueness and atomicity.
- [ ] Match each query to a primary key or necessary index.
- [ ] Justify a relational database, key-value store, search index or object store by capability.
- [ ] Separate large objects and analytical scans from online transactions where needed.
- [ ] Give each derived view a freshness target, deletion policy and rebuild source.
- [ ] Walk through a write, a read, a deletion and a restore.

[Data and storage overview](../README.md)
