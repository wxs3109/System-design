# News Feed: asynchronous indexing

> Function unchanged from 01–03. In this version, we first learn about reliable events and rebuildable derived indexes, without changing the online feed reading path.

## Reading order

1. [Why validate indexes before switching feed reads?](01-why-build-the-index-first-and-not-cut-the-feed-immediately.md)
2. [Outbox, events and derived indexes](02-outbox-events-and-derived-indexes.md)
3. [Index backfill, shadow validation and failure recovery](./03-backfill-shadow-validation-and-failures.md)
4. [When to switch to fan-out on write](04-signal-entering-fan-out-on-write-distributed-when-writing.md)

## What carries over from version 03

- Post and Follow are still relational database facts.
- `GET /feed` still uses version 3 of Redis + Read Replica JOIN.
- Replica latency, cache failure and database protection strategies remain unchanged.

## What this version adds

- Post Outbox and Follow Outbox;
- PostEvents and FollowEvents;
- Author Timeline index;
- Following and Followers derived indexes;
- Worker idempotence, DLQ, Backfill and Shadow Validation.

## Why isolate indexing from cutover?

Changing event delivery, index layout and the read path together makes it hard to isolate errors. Validate the event pipeline in shadow mode before it serves readers.

[Return to evolution route](../README.md)
