# Author timelines and per-post distribution mode

## Author Timeline

Version 04 built the author timeline in the background. Version 06 uses it to serve posts marked READ:

| Partition key | Sort key | Value |
|---|---|---|
| `author_id` | `rank_time DESC, post_id DESC` | distribution_mode, mode_version |

All Posts are written to Timeline, but Feed pull only selects Posts of `distribution_mode = READ`.

## Why store the mode on each post?

The author is currently in READ, which does not mean that all historical Posts should be changed to READ. Save when Post is created:

- `distribution_mode`;
- `mode_version`;
- `rank_time`.

Workers use the recorded mode on every retry. Re-reading the author’s current policy could split distribution of a single post across two paths.

## Distribution mode history

Feed Query reads the mode intervals of relevant authors within the feed time window in batches based on the user's Following list. Timeline is only accessed for authors with READ intervals.

Mode history is saved by author_id and cannot be copied into each follower's Following record, otherwise mode switching will create another huge fan-out.

## Mode switching

- WRITE → READ: The new Post after switching is marked READ; the old WRITE Post continues to read from FeedItem.
- READ → WRITE: The new Post after switching is marked WRITE; the old READ Post continues to read from the Timeline.
- No longer Backfill historical Posts when switching.

[Back to the version guide](README.md)
