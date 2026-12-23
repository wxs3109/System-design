# Time, Ordering and Unique IDs

A distributed system does not have a perfect clock that all machines can see instantaneously, nor does it have a natural global order of events. This topic addresses:

- When did the event occur, and how long did it take to process?
- Which events must be ordered?
- Do two attempts represent one business intent?
- How can a reader traverse changing data without unexpected gaps or duplicates?

## When time and ordering affect a design

- Displaying feeds, messages or audit logs by time;
- Setting lease durations, cache lifetimes and request deadlines;
- Handling late, duplicate or out-of-order messages;
- Resolving conflicts between regions that accept writes;
- Choosing IDs for routing, approximate ordering or unpredictability;
- Paginating through changing data with a cursor.

## Learning sequence

1. [Wall Clock, Monotonic Clock and Clock Skew](01-wall-clock-monotonic-clock-and-clock-skew.md)
2. [Event Ordering and Logical Clocks](02-event-ordering-and-logical-clock.md)
3. [Distributed Unique IDs](03-distributed-unique-id.md)
4. [Stable Ordering and Cursor Pagination](04-stable-ordering-and-cursor-pagination.md)

## Rules of thumb

- Use wall time for display and a local monotonic clock for elapsed time.
- Equal timestamps do not prove two events are duplicates. A later timestamp does not prove causality.
- Order only related work, often within one entity, partition or session.
- Use a unique sort key such as `(rank_time, post_id)` to stabilize page boundaries.
- ID randomness, ordering, length, information leakage and shard distribution need to be weighed together.

## Case mapping

- [News Feed home page read](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/04-home-page-reading-and-feeditem.md#why-keep-two-timestamps): stable ordering by `(rank_time, post_id)`.
- [News Feed Write Reliability](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/09-write-reliability.md): redelivery, lag and idempotent consumption.
- [Multi-tenant Platform Operation](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/08-from-item-to-operation-define-how-to-become-a-run.md#one-operation-multiple-attempts): one operation, multiple attempts and fencing tokens.
- [Short Link System](../../06-case-design/02-specific-application-system/01-url-shortener/README.md): Collision, enumeration and sharding trade-offs with short IDs.
