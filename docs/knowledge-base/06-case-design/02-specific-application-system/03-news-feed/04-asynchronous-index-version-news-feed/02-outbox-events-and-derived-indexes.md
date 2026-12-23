# Outbox, events and derived indexes

## Why do we need Outbox?

If the service commits a post and publishes an event in separate steps, it can crash between them. The post then exists without a `PostCreated` event.

So the same database transaction writes:

- Post or Follow fact changes;
- The corresponding outbox record.

Relay scans the Outbox and publishes the event at least once. Downtime after publishing and before marking may cause duplication, and consumers must be idempotent.

## Derived index

| Index | Source | Primary Key | Purpose |
|---|---|---|---|
| Author Timeline | Post | `(author_id, rank_time, post_id)` | Get Post ID by Author |
| Following | Follow | `(follower_id, followee_id)` | Who am I following |
| Followers | Follow | `(followee_id, follower_id)` | Who follows me |

At this time, Follow still uses `created_at` to represent the current following generation. The fifth version introduces explicit `follow_id` before cutting FeedItem.

## Idempotent rules

- Timeline: `unique(author_id, post_id)`;
- Following/Followers: only updated if the event version is not older than the current record;
- Confirm the message only after consumption is completed;
- Permanent errors go to DLQ, retaining event_id, entity_id and payload version.

## Success Boundary

Successful posting still only guarantees that the Post + Outbox has been committed, but does not guarantee that the derived index has been updated. 04’s online feed is still read from the fact database, so indexing delays will not cause users to miss posts.

[Back to the version guide](README.md)
