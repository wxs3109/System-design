# News Feed: a single-database design

> At about 100,000 daily active users, start with a relational join between follows and posts. No precomputed feed is needed.

## Reading order

1. [Scope and scale](01-scope-and-scale.md)
2. [Data model and relational schema](02-data-model-and-table-structure.md)
3. [Write operations and SQL](03-write-operations-and-sql.md)
4. [Reading and paginating the home feed](04-home-page-reading-and-paging.md)
5. [Feed APIs and error handling](05-interfaces-and-exceptions.md)
6. [Basic feed architecture and its limits](06-architecture-and-evolution.md)

## Design summary

Write posts and follows to the same relational database. On read, join current follows to posts, exclude deleted posts and anything published before the follow began, then page in descending `(created_at, post_id)` order. The next question is how to preserve acknowledged writes when the primary fails.

[Next: News Feed: data durability and failover](../02-data-reliable-version-news-feed/README.md)

[View News Feed evolution path](../README.md)
