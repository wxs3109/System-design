# Production guarantees and invariants

## Version positioning

> Keep the [feed contract](../00-0108-evolution-contract.md) unchanged while adding monitoring, reconciliation, replay and disaster recovery for the sharded hybrid feed.

For the evolution baseline, see [07 Sharding](../07-sharding-extension-news-feed/README.md), and for fixed functions, see [01–08 Evolution Contract](../00-0108-evolution-contract.md).

| Comparison items | 07 Sharding | 08 Recoverable production version |
|---|---|---|
| Features & API | Baseline | Remain unchanged |
| Feed Algorithm | Sharding Mixed Distribution | Remain unchanged |
| Data placement | Sharded by stable key | Remain unchanged |
| Cache Correctness | TTL and Event Expiration | Persistent Version + Event Invalidation + TTL Expiration Boundary |
| Silent Missing Writes | Manual troubleshooting | Periodic and incident-specific reconciliation |
| Disaster recovery | Sharded replicas | Clear backups, RPO/RTO and drills |

## Keep product boundaries unchanged

- Continued support for text-only posting, follow and unfollow, reverse chronological homepage feed, and deletion of your own posts.
- Likes, comments, reposts, recommendations, advertisements, complex privacy, pictures, videos and editing posts are not supported yet.
- External API paths remain unchanged.
- `GET /feed` still returns 20 items per page by default.
- Basic authentication and common error formats are still considered capabilities.

The cursor retains [version 06 paging](../06-hybrid-distribution-news-feed/03-mixed-reading-and-paging.md): both sources share `snapshot_time` and the stable sort key `(rank_time, post_id)`.

## Inherited fact model

- Since [version 06](../06-hybrid-distribution-news-feed/02-author-timeline-and-pattern-solidification.md), each Post keeps its original `distribution_mode` and `mode_version` across retries.
- Since [version 05](../05-fan-out-on-write-news-feed/02-data-model-and-feeditem.md), each follow interval has its own `follow_id`, `followed_at` and `unfollowed_at`.

## Fact data and derived data

| Type | Data | Description |
|---|---|---|
| Source-of-truth Data | User, Post, Follow | Business facts, cannot be guessed from Cache |
| Idempotency Store | Post creation reservations | A retry must reuse the reserved `post_id` |
| Derived Index | Author Timeline | Read Post ID by author, reconstructable from Post |
| Derived index | Followers | The reverse lookup index of Follow, which can be reconstructed from Follow |
| Derived index | FeedItem | Ordinary author's user homepage index, which can be reconstructed from Post and Follow |
| Cache | Post, Feed Head, Author Timeline, Following | Performance copy, recover from persistent data after loss |

Post and Follow take precedence over derived indexes. Rebuild stale views from authoritative records and replay later changes.

## API

| Resources | Interfaces |
|---|---|
| Posts | `POST /posts` · `DELETE /posts/{id}` |
| Follow | `POST /follows/{userId}` · `DELETE /follows/{userId}` |
| Home | `GET /feed` |

[Back to the version guide](README.md)
