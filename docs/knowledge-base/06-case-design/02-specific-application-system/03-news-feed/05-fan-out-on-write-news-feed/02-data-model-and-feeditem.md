# Follow intervals and the FeedItem data model

## Factual data

User, Post and Follow are still business facts. Post/Follow Outbox and Author Timeline, Following, and Followers have been established by 04.

## Followers reverse index

The reverse index maps an author to followers. Version 05 changes the authoritative model from a single active row to a history of follow intervals.

| Field | Description |
|---|---|
| `follow_id` | Unique ID of one follow interval |
| `follower_id` | Reader |
| `followee_id` | Author |
| `followed_at` | Start, inclusive |
| `unfollowed_at` | End, exclusive; null while active |

Following, Followers and FeedItem carry `follow_id`. Unfollowing ends an interval instead of erasing history. Enforce at most one active interval per pair.

### Migrating active follows without inventing history

1. Create `FollowCycle` beside the current table. Keep the old table authoritative during backfill.
2. Serialize updates for each pair. In one transaction maintain both representations and write the outbox event. If an unfollow races backfill, create the missing interval from the old row and close it before deleting that row.
3. Backfill each remaining active row with its original `created_at` and a stable initial ID. Recheck under the same lock so a stale snapshot cannot reopen an ended interval.
4. Compare active relationships at a common watermark. Switch authority to `FollowCycle` after validation. Maintain the old active rows during the rollback window.
5. After that window, stop updating the old table. An unfollow now sets `unfollowed_at`; a subsequent follow creates a new ID.

Intervals deleted before history capture began cannot be reconstructed. Backfill only what the old table proves.

## FeedItem

FeedItem is a derived index and does not save the body:

| Field | Description |
|---|---|
| `user_id` | The user who owns the home page is also the partition key |
| `post_id` | Post ID |
| `author_id` | Author, used for filtering and cleaning |
| `rank_time` | Post release time, determines feed sorting |
| `inserted_at` | Worker write time, only used for troubleshooting |
| `follow_id` | Follow interval that qualified this post |
| `followed_at` | Start of that interval |

Idempotent unique keys:

> `(user_id, post_id)`

Home page reading index:

> `(user_id, rank_time DESC, post_id DESC)`

## Why are there two times?

The Post published at 10:00 should still be ranked at 10:00 because it was retried until 10:05 before being distributed. So use `rank_time` for sorting and `inserted_at - rank_time` for distribution delay.

## Data ownership

- Post Store is the Source of Truth for body and deleted status.
- Follow Store is the Source of Truth for relationships.
- Both Followers and FeedItem can be reconstructed from fact data.

The read path requires that the follow_id of the FeedItem is still in the current valid period. If Bob unfollows Alice and follows Alice again, Bob gets a new follow_id, so the old FeedItem cannot be revived.

[Back to the version guide](README.md)
