# Stable Ordering and Cursor Pagination

## Why sorting by time is not enough

This query leaves the order of equal timestamps unspecified:

```sql
ORDER BY created_at DESC
```

Rows with equal timestamps can change order between queries, causing omissions or duplicates at a page boundary. Add a unique tie-breaker:

```sql
ORDER BY created_at DESC, post_id DESC
```

## Offset pagination under concurrent changes

```http
GET /posts?offset=100000&limit=20
```

Large offsets have several drawbacks:

- The database needs to skip a large number of records;
- Inserting a row before the next offset can repeat a row from the previous page;
- Deleting a row before that offset can skip an unseen row;
- An offset alone does not pin a consistent snapshot.

Offset pagination can still be useful for small, slowly changing admin lists that need arbitrary page jumps.

## Keyset pagination with a cursor

Assume non-null, immutable sort keys, one row per user and post, and an index on `(user_id, rank_time DESC, post_id DESC)`. The first page uses:

```sql
SELECT post_id, rank_time
FROM feed_items
WHERE user_id = :user_id
ORDER BY rank_time DESC, post_id DESC
LIMIT 20;
```

The next page uses the sort key of the last item on the previous page:

```sql
SELECT post_id, rank_time
FROM feed_items
WHERE user_id = :user_id
  AND (rank_time, post_id) < (:last_rank_time, :last_post_id)
ORDER BY rank_time DESC, post_id DESC
LIMIT 20;
```

These queries return candidates, not post text. Batch-load the text and deletion status from the Post Store. For the full feed read path, also select `follow_id` from `feed_items` to check the follow interval against the Follow Store. Skip deleted or ineligible posts. Fetch more candidates if needed to fill the page.

A cursor can encode the last sort key and query version:

```json
{
  "rankTime": "2026-08-13T10:00:00Z",
  "postId": "p-123",
  "queryVersion": 2
}
```

Protect the cursor against tampering with a signature or authenticated encryption, or return an opaque reference to server-side state. A cursor does not grant access.

## Binding a cursor to the query

Bind the cursor to the query, not just the last ID. Depending on the contract, include:

- The full sort key;
- Filters or their fingerprint;
- Tenant and caller;
- Query version;
- Snapshot or index version;
- Expiry.

Reject a cursor if the tenant, caller, filters or query version no longer match. Recheck current authorization on every page, including snapshot reads.

## Semantics when data changes

### Live Pagination

Read current data on each page. With immutable sort keys, new posts ahead of the cursor generally appear on refresh, not on later pages. Deletions disappear. This suits a live feed but is not a fixed snapshot.

### Snapshot Pagination

Pin a snapshot on the first request and read it on every later page. This supports complete exports or billing scans but requires retaining the snapshot or historical versions until traversal ends or the cursor expires.

The choice must be made explicitly. You can't promise both real-time updates and a completely fixed collection across many pages.

## What happens when rankings change?

Recomputing a personalized score can move a post across the cursor boundary. Choose among these policies:

- Pin the actual scores and tie-breakers for the session, not just the ranking algorithm;
- Precompute entries with a stable `rank_time`;
- Accept occasional duplicates and deduplicate by `post_id` on the client. This cannot recover omissions;
- Use a snapshot if complete traversal is required.

Refer to [News Feed homepage read](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/04-home-page-reading-and-feeditem.md#home-feed-read-path).

## Cross-shard pagination

If each user's feed lives on one shard, one local sort boundary is sufficient. When merging pages from several shards:

- Track the last emitted position per shard, or reuse a global boundary if all shards support the same unique ordering;
- Merge sorted results at the aggregation layer without advancing past unreturned rows;
- Budget for larger cursors or server-side merge state;
- Set a deadline for the slowest required shard.

This is also why access patterns should affect shard keys: common pagination is best placed on a single logical partition.

## Pagination checklist

- Is the sort key unique, immutable, and indexed?
- Is the cursor bound to the tenant, caller, filters and query version?
- Does the API promise live or snapshot pagination?
- Are duplicates or omissions acceptable after insertions, deletions or ranking changes?
- How does the server detect cursor tampering and enforce expiry?
- How many shards must each page read?
