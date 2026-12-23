# Indexes and query paths

An index is useful when it reduces the work needed for a specific query. Start with its predicates and output order, propose an index, then check rows scanned, write overhead and storage cost.

## Query properties

| Query property | Question |
|---|---|
| Lookup | Which equality key, range or keyword identifies candidates? |
| Filter | Which other conditions must hold? |
| Order | Which fields determine order and break ties? |
| Pagination | Does the caller use a cursor or offset? |
| Projection | Which fields and how many records are returned? |
| Scan volume | How many candidates must be read to fill a page? |
| Frequency | What are peak QPS and the read/write ratio? |
| Freshness | Can the query use a lagging derived view? |

For example, the next page of an author's posts uses an equality predicate, a two-field cursor and a deletion filter:

```sql
SELECT post_id, author_id, content, created_at
FROM posts
WHERE author_id = :author_id
  AND (created_at, post_id) < (:cursor_time, :cursor_id)
  AND deleted_at IS NULL
ORDER BY created_at DESC, post_id DESC
LIMIT 20;
```

The result is capped at 20, but the scan is not. If many posts are deleted, the database may inspect far more than 20 entries to fill the page.

## Where query time goes

A query can locate candidates by key, scan and filter a range, sort a broad result set or retrieve IDs from a specialized index. Measure rows and pages examined, remote partitions contacted, full records fetched and time waiting for locks or I/O. An index can improve lookup and sorting but cannot fix unbounded responses, contention or downstream latency.

## Primary Key, Unique Key and Secondary Index

### Primary Key

The primary key identifies one row:

```sql
PRIMARY KEY (post_id)
```

A lookup by `post_id` usually has a direct path, and there is no need to build the same secondary index.

### Unique Key

Unique indexes both provide query paths and protect business invariants:

```sql
UNIQUE (author_id, idempotency_key)
```

It prevents the same author from creating multiple posts using the same idempotency key. Uniqueness belongs to data correctness and cannot be deleted at will just because there are few queries.

### Secondary Index

Secondary indexes serve read directions other than the primary key. For example:

```sql
CREATE INDEX posts_by_author ON posts
  (author_id, created_at DESC, post_id DESC);
```

This index supports stable chronological paging by author. Check whether it includes the primary key and whether the query must fetch missing fields from the original row (a base table lookup). Support for unique indexes and online index creation varies by product.

## Choosing composite index order

For a common ordered index, start with equality predicates, then range or sort fields. Add a stable, unique tie-breaker. Include extra output columns only when measurements justify the cost.

For an author page, the [secondary index](README.md#secondary-index) starts with `author_id`, followed by `created_at DESC` and `post_id DESC`.

The index groups one author's entries in the requested order. `post_id` breaks ties when several posts have the same creation time.

### Index prefixes

An ordered index on `(tenant_id, workspace_id, created_at)` can narrow a time scan to one tenant and workspace. With only the tenant specified, the scan may cover every workspace in that tenant. A workspace-only predicate may not use the leading key efficiently and must not bypass tenant scope. Verify the actual plan: the leftmost-prefix rule is a useful heuristic, not a universal guarantee.

### Filtering versus sorting

When both `author_id` and `state` are fixed, consider:

```sql
CREATE INDEX posts_by_state ON posts
  (author_id, state, created_at DESC, post_id DESC);
```

If the query spans several states, the entries are grouped by state first and may need an extra sort to produce a single chronological list.

If the requested `state` matches only a few of this author's posts, the filter is highly selective and indexing it may save many reads. If it matches almost every post and changes often, compare the simpler index without `state`: it may scan nearly as few rows while costing less to maintain.

## Two query directions usually require two paths

A follow relationship supports two queries:

```sql
SELECT followee_id
FROM follows
WHERE follower_id = :user_id
ORDER BY followee_id
LIMIT 100;
```

```sql
SELECT follower_id
FROM follows
WHERE followee_id = :user_id
ORDER BY follower_id
LIMIT 100;
```

You can use:

```sql
ALTER TABLE follows ADD PRIMARY KEY (follower_id, followee_id);
CREATE INDEX follows_reverse ON follows (followee_id, follower_id);
```

The first query answers "Who do I follow?" and the second answers "Who follows me?" This is not a fan-out scenario, nor does it replicate business facts; it simply provides a reverse lookup path for the same relationship.

A key-value or wide-column store may use two lookup tables. Define which one is authoritative and how to update and verify the other. See [derived read models](../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md).

## Covering indexes and base table lookups

If the query needs fields absent from an index, the database may have to fetch the base row. For a frequent query returning only IDs, timestamps, visibility and state, a store that supports included columns could use this index:

```sql
CREATE INDEX posts_cover ON posts
  (author_id, created_at DESC, post_id DESC)
  INCLUDE (visibility, state);
```

The potential benefit is fewer extra reads; the cost is a larger index, more writes, and possibly less cache efficiency.

Avoid including large or frequently changing fields without measured benefits. This example does not cover the earlier query that also needs `content` and `deleted_at`. Check the execution plan rather than assuming an index-only scan.

## Selectivity and scan volume

Selectivity indicates how much a condition can narrow the candidate set.

- Querying by unique username is usually highly selective;
- state = active may hit most rows and has low selectivity;
- tenant_id may filter well in small tenants, but still leave a lot of data in very large tenants;
- The effect of created_at in the last minute depends on the write rate.

Compare rows scanned, rows removed by filtering and rows returned. Scanning a million entries to return 20 is expensive even with an index. Consider a narrower key range, a better index or a bounded product query.

### Testing skewed data

Small uniform test data can hide very popular authors, a few large tenants, common status values and peak-hour bursts. Test representative sizes, skew and parameter values.

## Sort and Pagination

### Offset paging

```sql
SELECT post_id, created_at FROM posts
WHERE author_id = :author_id
ORDER BY created_at DESC, post_id DESC
LIMIT 20 OFFSET 100000;
```

Offsets make page jumps simple, but a deep page can require skipping many earlier rows. Concurrent inserts or deletes can shift rows between pages.

### Cursor pagination

```sql
SELECT post_id, created_at FROM posts
WHERE author_id = :author_id
  AND (created_at, post_id) < (:cursor_time, :cursor_id)
ORDER BY created_at DESC, post_id DESC
LIMIT 20;
```

Pass the last row’s two sort values into the next request. The ID breaks ties at the same timestamp. Omit the comparison for page one. A cursor avoids skipping the entire prefix, but filters can still require many reads. Stable keys do not freeze changing data. See [stable ordering and cursor pagination](../../02-core-concepts/10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md).

## Index types and costs

| Type | Suitable access pattern | Check |
|---|---|---|
| Ordered B-tree or B+ tree | Equality, ranges, ordered scans and composite prefixes | Key order and write cost |
| Hash index | Exact match on the complete key | Usually cannot supply a range or sort order |
| Inverted index | Map terms to documents for full-text retrieval | Relevance, freshness, permissions and deletions |
| Spatial index | Proximity, intersection or containment | Coordinate system, precision and candidate count |

### LSM versus secondary indexes

A log-structured merge tree (LSM tree) describes how an engine stores and merges writes. A secondary index describes an additional lookup path, such as posts by author instead of by ID. An engine can store a secondary index in an LSM tree. Sustained writes may benefit, but measure read and space amplification, compaction I/O and tail latency.

## When to separate specialized queries

First test the full-text, spatial or analytical capabilities of the existing store. A separate index becomes attractive when relevance or geographic queries exceed its capabilities, reporting scans hurt online requests, or index builds exceed resource budgets.

For a separate view, define its authority, update lag, deletion and access checks, schema compatibility, rebuild procedure and integrity tests. See [derived view contracts](../05-source-of-truth-and-derived-view/README.md).

## Index maintenance and lifecycle costs

Budget for index maintenance:

- Adding, updating and deleting may maintain multiple indexes at the same time;
- Indexes occupy storage and memory cache;
- Updating indexed fields is usually more expensive than updating non-indexed fields;
- Building large indexes may consume I/O, CPU, and temporary space;
- Useless or duplicate indexes increase costs without stable read benefits;
- During schema migration, the old and new indexes may temporarily coexist.

Document the decision for each index:

| Decision items | Examples |
|---|---|
| Query served | Author homepage paging in reverse chronological order |
| Target upper bound | Return 20 per page and measure how far the scan goes |
| key order | author_id, created_at, post_id |
| Is it unique | No |
| Expected selectivity | Target single author first |
| Cost | Each post adds an index write |
| Removal criteria | The query is removed, or its execution plan no longer uses this index |

Don't keep indexes that "might be useful later" but don't have an owner and query source.

## Verifying a query plan

Compare the chosen access path, estimated and actual rows scanned, rejected candidates, extra sorts, temporary results and base table lookups. Compare typical parameter values with the largest tenants. For a database that supports it, a bounded example is:

```sql
EXPLAIN ANALYZE
SELECT post_id FROM posts
WHERE author_id = :author_id
ORDER BY created_at DESC, post_id DESC
LIMIT 20;
```

An execution-based plan can actually run the query and consume resources. Use a safe test environment. The fact that an index appears in the plan is not enough: check the scan volume.

### Verification order

1. Prepare data close to real scale and skew;
2. Select ordinary users, large users and boundary time range;
3. Record the scan volume, return volume and tail latency;
4. Add or adjust an index;
5. Compare read benefits with write and space costs;
6. Save queries, plans, and reasons for decisions.

## Multi-tenant index

Bind the authorized tenant context to every shared-table query:

```sql
SELECT item_id, name, created_at
FROM items
WHERE tenant_id = :tenant_id
  AND workspace_id = :workspace_id
  AND (created_at, item_id) < (:cursor_time, :cursor_id)
ORDER BY created_at DESC, item_id DESC
LIMIT 50;
```

Candidate index:

```sql
CREATE INDEX items_by_workspace ON items
  (tenant_id, workspace_id, created_at DESC, item_id DESC);
```

The index improves lookup speed. It does not authorize the caller. See [tenant-scoped queries](../08-multi-tenant-data-layout/README.md#tenant-context-in-queries).

## Candidate paths by case

### News Feed

| Query | Candidate Path | Description |
|---|---|---|
| Read details by post_id | Post primary key | Return an authoritative record |
| Author homepage | (author_id, created_at, post_id) | Reverse chronological cursor pagination |
| Who I follow | (follower_id, followee_id) | Forward lookup |
| Who follows me | (followee_id, follower_id) | Reverse lookup |
| Home Timeline | (viewer_id, rank/time, post_id) | Derived view, not the authoritative post |
| Search text | Inverted index | Return candidate ID and handle permissions and deletion |

Compare [feed fan-out strategies](../../06-case-design/02-specific-application-system/03-news-feed/05-fan-out-on-write-news-feed/01-why-pre-generate-feeds.md) separately from the index used to retrieve a page.

### Booking

| query or constraint | candidate path |
|---|---|
| Get Reservation | reservation_id primary key |
| User order list | (user_id, created_at, reservation_id) |
| Show seat status | (show_id, seat_id) unique or authoritative inventory key |
| City and date searches | Composite/geographically derived indexes for search |

A search result is a candidate, not a reservation. Check and claim inventory atomically against the authoritative record. See [concurrency control](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/README.md).

## Index pitfalls and interview review

Several single-column indexes do not necessarily supply the order of a composite index. A low-selectivity predicate, a deep offset or an oversized covering index can still make a query expensive. Test with realistic data before adding another index.

1. Specify filtering, order, pagination and result size.
2. Justify the order of columns and the tie-breaker.
3. Estimate candidate rows scanned per page and compare with the plan.
4. Weigh fewer base table lookups against write, storage and migration costs.
5. Identify any missing path for reverse lookups, search or geography.
6. Explain how to validate under skew and when to remove an unused index.
