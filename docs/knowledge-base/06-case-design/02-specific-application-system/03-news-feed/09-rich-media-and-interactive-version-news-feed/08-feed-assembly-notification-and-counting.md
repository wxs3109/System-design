# Feed assembly, notifications and counters

## FeedItem does not copy media

As in version 08, each FeedItem keeps the post and author IDs, `follow_id`, ordering and distribution metadata. A repost candidate also keeps `reason` and `actor_id`; its `rank_time` is the repost time and its `follow_id` is the reader's follow of the reposter ([repost rules](07-replies-threads-forwards-and-quotes.md#repost)). Fetch media URLs, counts and author profiles separately rather than copying them into millions of FeedItems:

- Video status and thumbnail will change;
- Count high-frequency changes;
- The author's avatar and name may be updated;
- Deletions and reviews need to take effect quickly.

## Hydration process

```mermaid
flowchart TD
    C["Feed candidates"] --> P["Batch-load posts"]
    P --> A["Authors"]
    P --> M["Media metadata"]
    P --> N["Counts"]
    A --> F["Apply visibility policy"]
    M --> F
    N --> F
    F --> R["Response"]
```

Feed Query Service uses request-scoped DataLoader or batch RPC to avoid N+1 calls for 20 Posts.

## Media information returned to the client

The Feed API returns displayable variants and playback entries, not object storage internal keys:

```json
{
  "media_id": "m1",
  "type": "video",
  "status": "READY",
  "poster_url": "https://cdn/...",
  "aspect_ratio": 1.7778,
  "playback_url": "https://playback/.../manifest"
}
```

## Interactive events

Like, Reply, Repost, Quote, and Mention publish an InteractionEvent after the fact is written. Different consumers process independently:

| Consumer | Results |
|---|---|
| Counter Worker | Update the relevant interaction count |
| Notification Worker | Create and push notifications |
| Feed Distribution | Repost/Quote into candidate feed |
| Search Indexer | Update searchable documents and interaction signals |
| Analytics | Append behavioral events |

## Counter Store

High frequency counting should not lock the Post main row. Counter Store is sharded by post_id, using stripe if necessary:

```text
(post_id, counter_type, stripe_id) → count
```

Sum the stripes on read and compact them periodically. A like increments the derived count; removing it decrements the count. Deduplicate by `event_id` and apply changes atomically with the deduplication record so redelivery does not count a like twice.

## View Count

Returning a post in the feed does not count as a view: prefetching, bots, and swiping all create noise. The client sends ViewEvent after reaching the visible area and dwell time defined by the product.

View pipeline performs sampling, anti-cheating, deduplication and streaming aggregation. Exact raw events go into analytics storage, and the feed displays an approximate count.

## Notification deduplication and aggregation

- Repeated Likes by the same user on the same Post will not generate multiple notifications.
- Multiple users' short-term Likes can be aggregated into one "X and other people liked your post".
- A reverse notification is usually not sent when the user cancels the Like.
- Blocked/mute or invisible Posts should not leak notification content.
- Deduplicate notifications by event ID.

[Back to the version guide](README.md)
