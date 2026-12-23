# News Feed: the fixed contract for versions 01–08

Versions 01–08 scale the same product. Keeping the external behavior fixed lets us distinguish an architectural change from a new feature.

## Fixed function

Versions 01–08 support:

1. Publish plain text Post;
2. Delete your own Post;
3. Follow or unfollow users;
4. Read the Following Feed arranged in reverse chronological order;
5. keyset cursor paging;
6. Exclude posts published before the current follow interval;
7. Hide deleted posts and posts from ended follow intervals.

The Following Feed contains only posts from **other users the reader follows**. Self-follow is not allowed, so the author sees the published post in the create response, not automatically in their home feed. If the product instead promises immediate self-visibility, merge the author's recent committed posts on read, check deletion and the same paging boundary, and deduplicate by `post_id`. That extra read is not part of versions 01–08.

## Explicitly not supported

Versions 01–08 do not support Like, Reply, Repost, Quote, Bookmark, pictures, videos, recommendations, searches, advertisements, private messages, and live broadcasts.

Like was first added in the rich media and interactive version in version 09. It is not a scaling issue with 01–08 and should not appear in Service, Store, API, or architecture diagrams for these versions.

## Fixed external API

| Capabilities | API |
|---|---|
| Post | `POST /posts` |
| Delete post | `DELETE /posts/{id}` |
| Follow | `POST /follows/{userId}` |
| Unfollow | `DELETE /follows/{userId}` |
| Home | `GET /feed` |

Internal storage, events, and workers can change, and client API paths and product semantics remain the same.

## Data invariants

- Post is the Source of Truth for the text, author, publication time and deletion status.
- Follow is authoritative for the current follow relationship. From version 05 onward it also retains ended follow intervals.
- Caching, Following, Followers, Author Timeline and FeedItem are all derived data.
- Derived indexes must be rebuildable from the authoritative records. Losing an index is not the same as losing a post.
- After a request returns success, the system must be clear about what success means and which persistence boundary is guaranteed.
- `rank_time` always comes from Post publishing time and cannot be replaced by Worker writing time.

## Must answer for each level

1. Which indicator or fault on the previous level triggers the upgrade?
2. What are the only new components added at this level?
3. What data is migrated from the old structure to the new structure?
4. How to backfill, shadow validation, traffic cutover and rollback?
5. What Missing Writes, duplications, delays, or losses will the new component cause?
6. What’s still unresolved next?

[Return to News Feed evolution path](README.md)
