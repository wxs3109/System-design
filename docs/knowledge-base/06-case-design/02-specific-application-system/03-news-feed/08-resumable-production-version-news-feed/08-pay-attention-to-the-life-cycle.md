# The follow relationship lifecycle

## How old candidates can reappear

If Follow is deleted directly when unfollowing, and the old FeedItem is not cleared immediately, then after Bob follows Alice again, the old FeedItem may re-pass the "currently followed" check.

This would violate this version's semantics:

> New followers will not add historical posts.

## The Follow store is authoritative

Assign a new `follow_id` on each new follow. Unfollowing closes the interval without deleting it:

| Field | Description |
|---|---|
| `follow_id` | Unique ID of one follow interval |
| `follower_id` | Reader, such as Bob |
| `followee_id` | Author, such as Alice |
| `followed_at` | Inclusive start of the interval |
| `unfollowed_at` | Exclusive end, or null while active |

The same pair of users can have multiple histories, but there can only be one current relationship of `unfollowed_at IS NULL` at most.

Example:

| follow_id | follower | followee | followed_at | unfollowed_at |
|---|---|---|---|---|
| F1 | Bob | Alice | 10:00 | 12:00 |
| F2 | Bob | Alice | 15:00 | null |

F1 and F2 are different follow intervals.

## Following and Followers are indexes

Follow Store preserves factual history. In addition, two current relationship indexes are maintained:

| index | entry | value example | purpose |
|---|---|---|---|
| Following | Bob | Alice → F2 | Who Bob is currently following |
| Followers | Alice | Bob → F2 | Who currently follows Alice? |

If the indexes disagree, the active `follow_id` in the Follow store determines eligibility.

Following or unfollowing updates the Follow fact and Outbox first; the background consumer idempotently updates Following, Followers and related caches.

## Following an author

1. In one transaction, check that no active relationship exists, create interval F2, advance `follow_version` and record `FollowStarted` in the outbox.
2. Update Following and Followers asynchronously using F2 and the follower's monotonically increasing `follow_version`.
3. Include only posts with `rank_time >= F2.followed_at`. WRITE candidates must also carry F2. READ candidates are selected from the author timeline.

## Unfollowing an author

1. Close the current interval by setting `unfollowed_at`, advance `follow_version` and record `FollowEnded` in the same transaction.
2. Reject candidates for that interval at read time. Invalidate the following list and feed head.
3. Remove matching index entries and FeedItems asynchronously. Check the interval ID before removing anything so a delayed F1 event cannot remove F2.

## Why following again does not restore old posts

A post at 11:00 might have a WRITE candidate tagged F1. At 15:00 the active interval is F2, so that candidate fails the ID check. A READ post at 11:00 fails the time check instead. Neither path restores the old content.

## Rebuilding both follow indexes

Scan active intervals in the Follow store. Recreate both index entries with each original `follow_id`. Compare at a shared watermark, apply later events and remove orphaned entries only if their versions are still stale. Comparing just the two user IDs cannot distinguish F1 from F2.

[Back to the version guide](README.md)
