# Home feed reads and follow intervals

## Reading steps

1. Fetch candidates from the feed cache or FeedItem partition for Bob.
2. Page in descending `(rank_time, post_id)` order and fetch posts in batches.
3. Reject deleted posts and candidates whose `follow_id` no longer matches the active follow interval. A stale cache is not sufficient proof of visibility.
4. If fewer than 20 items survive, scan older candidates within the request budget. Return a short page rather than bypassing visibility checks.

## New follows do not include older posts

If Bob follows Alice at 12:00, only posts with `rank_time >= 12:00` qualify. Following does not scan Alice's earlier posts.

## Unfollowing an author

End the interval in the Follow store first. Then remove the matching index entries, invalidate Bob's feed cache and clean up candidates for that interval asynchronously. If Bob follows Alice again, the new interval has a different ID. Late cleanup must target the old ID only.

## Post deletion

Mark the authoritative post deleted before acknowledging the request. Filter deleted posts on read while cache invalidation and physical cleanup run in the background.

[Back to the version guide](README.md)
