# Data models, primary keys and schemas

You know which data you have. Now decide what *one record* is.

Begin with the rules that must always be true, not with the columns. For a news feed:

- Nobody can follow the same person twice.
- Each post has exactly one author.
- A deleted post is not shown.

Each rule turns into something in the tables:

```text
User(user_id, username)
Post(post_id, author_id, content, created_at, deleted_at)
Follow(follower_id, followee_id, created_at)     unique: (follower_id, followee_id)
```

Three lessons show how to get there:

1. [Objects, relationships and aggregate boundaries](01-objects-relationships-and-aggregation-boundaries.md): what gets its own record, and what changes together?
2. [Primary keys, unique keys and references](02-primary-key-unique-key-and-reference.md): how do you prevent the same thing from existing twice?
3. [Data organization and schema contracts](03-data-organization-and-schema-contract.md): what may be copied, and what goes inside what?
