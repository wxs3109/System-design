# Data inventory, sources of truth and access patterns

Before choosing storage, answer three questions: what data exists, which copy resolves a conflict, and how do requests read and change it?

## What belongs in a data inventory?

Table names alone do not explain the design. For each kind of data, record:

| Field | Question |
|---|---|
| Name and role | Is it an entity, event, blob or derived view? |
| Purpose | Which operations create and consume it? |
| Owner | Which service can change it? |
| Source of truth | Which record resolves discrepancies? |
| Identity | What are the stable ID and business uniqueness rules? |
| Scale | What are the record size, daily growth, total volume and hot fraction? |
| Lifecycle | What retention, archiving, deletion and audit rules apply? |
| Recovery | Can the data be rebuilt? From which inputs? |

“Many posts” tells you little. At 100 million new posts per day and 500 bytes of text per post, seven days of text alone occupy 350 GB. Use [storage estimates](../../01-Back-of-the-Envelope/03-storage-capacity-estimate.md) to account for indexes and replication.

## Four common data roles

### Entity: current state

A user, post, reservation, workspace or video has an identity that survives updates. Record its ID, state, creation time and version. One entity may span several database rows or storage objects.

### Event: a fact that occurred

`VideoPlayed`, `PaymentAuthorized`, `ItemPermissionChanged` and `PostPublished` describe past actions. An event usually includes an ID, type, occurrence time, actor or subject ID, and payload version. Append events rather than overwriting history. A database row update is not necessarily a meaningful business event. See [reliable delivery and idempotent consumption](../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md).

### Blob: content accessed by key

Applications often read images, videos, documents and model files as whole objects or byte ranges. Store queryable metadata such as owner, permissions, status, key, size, checksum and version in the database. Store the bytes in object storage when transfer costs, scale or lifecycle differ from those of the metadata.

### Derived view: a representation for a specific read

Search indexes, feed timelines, rankings, daily play counts and thumbnails are usually derived. Ask whether the result can be rebuilt from retained authoritative inputs and transformation rules. If not, find out which original fact or version would be lost.

## Source of truth and ownership

The post service owns the authoritative text, visibility and deletion status. A cache, search engine, timeline and analytics warehouse can all hold copies. Edit the authoritative record first. If search returns an old version, check current permissions and deletion status before showing it. Rebuild missing entries from the source and compare versions to verify coverage.

The business owner defines valid changes. A database administrator operating the payment database does not thereby own payment state transitions. Keep the write path explicit, even if reads normally use derived copies.

## Query types and access paths

Describe filters, ordering, result size and latency rather than just saying “query posts.”

### Point lookup

```sql
SELECT video_id, title, state
FROM videos
WHERE video_id = :video_id;
```

A unique index on `video_id` identifies at most one candidate. Check access rights before returning it.

### Range query

For the next page of an author's posts, pass both sort fields from the last row of the previous page:

```sql
SELECT post_id, created_at, content
FROM posts
WHERE author_id = :author_id
  AND deleted_at IS NULL
  AND (created_at, post_id) < (:cursor_time, :cursor_id)
ORDER BY created_at DESC, post_id DESC
LIMIT 20;
```

Omit the cursor predicate on the first page. Use non-null sort fields and a unique, stable `post_id`. If the page ends at time T with ID 42, a post at T with ID 41 still qualifies. A time-only predicate would skip it. An ordered index on `(author_id, created_at DESC, post_id DESC)` matches the equality prefix and descending range.

### Relationship lookup

“Whom do I follow?” starts with `(follower_id, followee_id)`. “Who follows me?” starts with `(followee_id, follower_id)`. One relationship often needs two index directions.

### Full-text search

Find posts matching keywords that the viewer may read. An inverted index can retrieve and rank candidates. The post service still owns the text and visibility rules.

### Geospatial query

Find open stores within 3 km. Retrieve nearby candidates, check distance and opening hours, and confirm volatile facts such as price or inventory with their owners.

### Graph traversal

Find paths of up to three hops between two people. Consider specialized graph support when multi-hop traversal dominates the workload, not merely because records are related.

### Aggregation query

Sum playback time by day and region over the past year. Isolate the historical scan from short online transactions and specify how fresh the totals must be.

## News Feed access patterns

| Operation | Filter and result | Load | Correctness and freshness |
|---|---|---|---|
| Post details | One visible, undeleted `post_id` | High read QPS | Enforce current access and deletion state |
| Author page | `author_id`, newest 20 posts | Online | Allow brief indexing lag |
| Home feed | `viewer_id`, 20 ranked entries | Highest read QPS | Allow stale ranking but enforce permissions |
| Search | Keywords and language, top 20 by relevance | Online | Aim for visibility within one minute |
| Post count | Aggregate by region and time | Background | Hourly updates may suffice |

Treat these as example targets. Define measurable freshness separately from [consistency and session guarantees](../../02-core-concepts/03-cap-and-consistency-model/03-consistency-model-and-session-guarantee.md).

## One record, several read paths

Use the authoritative post for updates by ID, an ordered index for author pages, an inverted index for keyword relevance and a materialized view for a reader's timeline if the workload warrants it. Each copy needs a purpose, source and freshness contract.

## Latency and resource budgets

- **Online:** a person waits for a login, a detail page or a seat hold. Bound scans and page sizes and keep dependencies short.
- **Background:** transcoding and index backfills need throughput limits and resumable progress so they do not crowd out online requests.
- **Analytical:** revenue and retention reports may scan long periods. Isolate compute and define how old the inputs can be.

## Data inventories for three systems

### Ticket Booking

| Data | Data role | Source | Primary access patterns |
|---|---|---|---|
| Show, Seat | Entity | Catalog / Inventory Store | List seats by show |
| Reservation | Entity | Reservation Store | Query by reservation ID, user, status |
| Payment | Entity / State Machine | Payment Store | Query by payment ID, business key |
| Payment Callback | Event | Original receipt record | Deduplication and auditing by provider event ID |
| Available seat count | Derived View | Derived from seat status | Display only, not a guarantee of availability |

Prevent overselling by claiming a seat conditionally in authoritative inventory, never by decrementing a displayed availability estimate.

### YouTube

| Data | Data role | Source | Primary access patterns |
|---|---|---|---|
| Video Metadata | Entity | Metadata Store | Lookup by `video_id`, pagination by owner |
| Original video | Blob | Source Object | Upload, range reads, transcoding input |
| Transcoded file | Derived Blob | Generated from specified source version | Select a rendition by resolution and bitrate |
| Search Document | Derived View | Derived from Metadata | Keyword search |
| Play Event | Event | Append-only event log | Analytics ingestion |
| Play statistics | Derived View | Aggregated playback events | Display and reports |

### Multi-tenant data platform

| Data | Data role | Source | Primary access patterns |
|---|---|---|---|
| Workspace, Item | Entity | Metadata Store | Look up and list within `tenant_id` |
| Item Definition | Versioned Blob/Document | Definition Store | Read by item and version |
| Operation, Attempt | Entity / Execution record | Operation Store | Query by status, item, time |
| User files and tables | Blob/Table | Shared Data Storage | Check item authorization before access |
| Logs and Metrics | Event / Time Series | Telemetry Store | Filter by tenant, operation and time |

Item metadata, execution attempts and user content have different retention and access rules even when they share the same tenant boundary.

## Access pattern pitfalls

### Unbounded query

"List all posts by a user" will grow over time. Use a stable order and cap each page.

### Low selectivity filtering

If most records match `status = ACTIVE`, narrow the scan by tenant, owner, queue or time range as appropriate.

### Unstable paging

Records can share the same `created_at`. Break ties with a stable unique ID and include both fields in the cursor. See [Stable Ordering and Cursor Pagination](../../02-core-concepts/10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md).

### Filtering after retrieval

Fetching 10,000 items to find 20 authorized results increases latency. Apply scope and visibility filters as early as possible and enforce current authorization before returning any data.

### Treating counts as guarantees

Like and play counts may tolerate aggregation lag. A seat purchase requires a successful inventory update, not a positive cached count.

## Access pattern checklist

- [ ] Record the role, owner and lifecycle of each data type.
- [ ] Identify the authoritative inputs for each derived view.
- [ ] Specify filters, ordering, result limits and pagination for core queries.
- [ ] Distinguish online, background and analytical work.
- [ ] Define freshness targets and permission checks separately.
- [ ] Check both relationship directions and test ties at page boundaries.

[Data and storage overview](../README.md)
