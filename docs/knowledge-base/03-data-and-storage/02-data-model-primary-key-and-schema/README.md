# Data models, primary keys and schemas

Start with the operations in the [data inventory](../01-data-inventory-source-of-truth-and-access-pattern/README.md). Determine which objects have independent identities, which fields must change together and which constraints the storage system must enforce.

## Learning sequence

1. [Objects, relationships and aggregate boundaries](01-objects-relationships-and-aggregation-boundaries.md): decide what to group and when to reference a separate record.
2. [Primary keys, unique keys and references](02-primary-key-unique-key-and-reference.md): distinguish identity from business uniqueness and scope both to the right tenant.
3. [Data organization and schema contracts](03-data-organization-and-schema-contract.md): choose what to duplicate and define state, time and version semantics.

## Start with invariants

An invariant is a rule that must hold after every committed change. Examples:

- A username is unique within the specified namespace;
- A user cannot follow the same person repeatedly;
- There cannot be two valid reservations for the same seat at the same event;
- Each item belongs to a tenant and workspace;
- Each operation records the item definition version it executes;
- Ordinary detail queries exclude deleted posts.

Use these rules to choose keys, boundaries and reference versions. Show which constraints the database enforces and how the service protects any remaining invariants.

## News Feed schema sketch

Taking News Feed as an example, the minimum output is:

```text
User(user_id, username, ...)
Post(post_id, author_id, content, visibility, created_at, deleted_at)
Follow(follower_id, followee_id, created_at)
FeedItem(viewer_id, post_id, author_id, rank_key, ...)
```

- **Primary key:** `Post.post_id` identifies a post.
- **Business uniqueness:** `(follower_id, followee_id)` identifies a current follow relationship.
- **Reference:** `Post.author_id` refers to `User.user_id`.
- **Authority:** `Post` owns the content. Rebuild `FeedItem` from posts, relationships and ranking inputs.

## Related topics

For enforcement and deployment choices, see [concurrency control](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/README.md), [partitioning](../../02-core-concepts/08-partition-sharding-and-hotspot/README.md) and [derived read models](../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md).

[Data and storage overview](../README.md)
