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

## Delivered and read positions

A cursor can also record progress through a stream that keeps growing. Consider a repair team's task board. Omar adds tasks, and Maya sees them on her phone and her laptop. Omar wants to know whether each task reached her and whether she has read it.

### Number the items in each stream

Give every board its own sequence: 1, 2, 3 and so on. One authority per board assigns the number when it stores the task, as in [ordering in large conversations](../08-partition-sharding-and-hotspot/05-case-study-and-design-checklist.md#chat-ordering-in-large-conversations). Different boards need no shared order.

Progress can then be one number: "everything up to 118". For a board with 100 members and 3,000 tasks, one read position per member means 100 values. A read mark per member and task could mean 300,000.

### Three facts, advanced by different parties

| Fact | Meaning | Who advances it | Kept per |
|---|---|---|---|
| **Sent** | The server has stored the task and given it a number | Server, after the commit | Task |
| **Delivered** | A device has stored the task locally | That device, by acknowledging it | Board and **device** |
| **Read** | The person has seen the task | Any of that person's devices, when it shows the task | Board and **user** |

None of these proves the next. A stored task may never reach an offline laptop, and a delivered task may sit unopened for days.

Delivery is per device because each device has its own local copy. Reading is per user because Maya should not have to read a task twice. Decide what Omar sees when Maya has two devices: "delivered" could mean any device or every device. State the rule.

### A worked example

The latest task on the board is 120. Maya's laptop has been offline.

| Position | Value |
|---|---|
| Delivered to Maya's phone | 120 |
| Delivered to Maya's laptop | 112 |
| Read by Maya | 118 |

- **Status of task 119:** it reached the phone, so under the "any device" rule Omar sees "delivered". Her read position is 118, so it is not "read".
- **Unread count:** 120 − 118 = 2. If tasks can be deleted, or Maya's own tasks should not count, count the matching tasks after 118 instead of subtracting.
- **Laptop reconnects:** it asks for tasks after **112**, its own delivered position, and receives 113 to 120. Starting from the read position of 118 would leave 113 to 118 missing on the laptop forever, although Maya read them on her phone.

Catch-up can use the keyset query above, in ascending sequence order and one page at a time. Check on every page that the user may still see the board. If the laptop's position is older than the history you keep, send a full copy instead.

### Move positions forward only

Messages between client and server can be repeated or arrive late. Suppose the laptop sends an old "read up to 115" after the phone reported 118. Keep the larger value:

```sql
UPDATE read_positions
SET read_seq = :seq
WHERE board_id = :board_id AND user_id = :user_id
  AND read_seq < :seq;
```

Here the update changes nothing, and repeating it is harmless. Reject a position beyond the latest task on the board.

A delivered position means that nothing before it is missing. If the phone has stored 119 and 121 but not 120, it acknowledges 119, fetches 120, and only then acknowledges 121. If 120 was deleted, the server returns a deletion marker for it. Advance the position after saving the tasks locally, not when bytes arrive. If the device crashes in between, the server sends the tasks again and the device drops duplicates by task ID.

### A push notification is only a hint

When no connection is open, the server can ask the phone platform's push service, such as APNs or FCM, to show a notification. An accepted push request means only that the push service took it. The notification may arrive late, be merged with another or never appear.

Do not mark a task delivered because a push was sent. When the app runs, it connects, fetches everything after its own position and acknowledges what it saved. If every push is lost, the next connection still finds all the tasks.

### When a position is the wrong tool

One number cannot say "read 120 but not 117". If users mark items in any order, store a flag per item. Read positions also add a write each time someone reads. If nobody needs read status on other devices or for the sender, do not collect it.

## Pagination checklist

- Is the sort key unique, immutable, and indexed?
- Is the cursor bound to the tenant, caller, filters and query version?
- Does the API promise live or snapshot pagination?
- Are duplicates or omissions acceptable after insertions, deletions or ranking changes?
- How does the server detect cursor tampering and enforce expiry?
- How many shards must each page read?
- Does each device catch up from its own delivered position, not the user's read position?
