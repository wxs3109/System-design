# Hybrid distribution and cursor pagination

## Two types of sources

| Post distribution mode | Home Page Candidate Sources |
|---|---|
| `WRITE` | Pre-written FeedItem |
| `READ` | Author's Author Timeline |

The homepage only selects the source based on the `distribution_mode` recorded by each Post, and does not reinterpret historical posts based on the author's current mode.

## Reading process

Take Bob as an example:

1. Read Bob’s FeedItem and obtain the WRITE Post candidate.
2. Fetch Bob's active follow intervals, including `follow_id` and `followed_at`.
3. Find followed authors with READ intervals in the feed retention window.
4. Fetch READ posts from their timelines.
5. Merge candidates in descending `(rank_time, post_id)` order.
6. Deduplicate by `post_id`.
7. Check current post and follow state and remove ineligible candidates.
8. Return up to 20 items.

Author Timeline saves all Post IDs, but this read path only accepts `distribution_mode = READ` Posts. FeedItem only corresponds to WRITE Post.

## Why deduplicate candidates?

Normally, a Post comes from only one source. However, deployment, Replay, mode switching and historical data repair may cause short overlap. Deduplication by post_id is a cheap defense to avoid users seeing it twice.

## Stable sort key

Both types of sources are used uniformly:

> (rank_time, post_id)

`rank_time` is the Post publishing time, not the actual writing time of FeedItem. `post_id` is used to break ties at the same time.

## First request

The first time `GET /feed` records `snapshot_time` on the server. Candidate Post must satisfy:

> rank_time <= snapshot_time

When returning 20 items, cursor encoding:

| Field | Meaning |
|---|---|
| `snapshot_time` | The latest time allowed to be seen in this browsing session |
| `last_rank_time` | Sorting time of the last item on the previous page |
| `last_post_id` | The post_id of the last post on the previous page |

The Cursor is opaque to the client and should be signed to prevent tampering.

## Next page request

Both FeedItem and Author Timeline sources apply the same boundaries:

- `rank_time <= snapshot_time`;
- The sort key is strictly less than `(last_rank_time, last_post_id)`.

The two types of results are combined again to get the next page.

New Posts generated during browsing are not inserted into the next page, but appear when the user refreshes the feed and creates a new snapshot.

## Visibility changes between pages

`snapshot_time` limits the range of publication times. It is not a snapshot of the underlying indexes: late arrivals can be missed until refresh. Recheck visibility on every page.

- Reject deleted posts even if an old candidate remains cached.
- If Bob unfollows Alice, reject candidates for the ended interval.
- If Bob follows Alice again, require a matching current `follow_id` for WRITE posts and `rank_time >= followed_at` for READ posts.

## Filling a short page

Deletion and unfollowing can remove candidates. Fetch more than 20 IDs, but cap the work per request.

You can take a small batch of each of the two sources at a time, for example 50, after filtering and merging:

- Return if 20 items are enough;
- If there is insufficient, continue to take a batch from the source that has not been exhausted;
- When the internal scan limit is reached and still insufficient, return to a shorter page and record the metrics.

A sudden rise in candidates scanned per returned post can indicate delayed cleanup after deletions or unfollows.

[Back to the version guide](README.md)
