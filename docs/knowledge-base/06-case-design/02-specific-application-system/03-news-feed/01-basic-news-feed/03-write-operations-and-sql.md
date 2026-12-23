# Write operations and SQL

## Write overview

- Post: Insert a row in Post.
- Follow: Insert a row in Follow; delete the row on unfollow.
- Delete Post: Mark the Post as deleted.

## Idempotent post creation

The client passes in `Idempotency-Key` when calling `POST /posts`. The service writes it to `posts.idempotency_key` and relies on `UNIQUE (author_id, idempotency_key)` to prevent retries from creating duplicate posts.

```sql
INSERT INTO posts (author_id, content, idempotency_key)
VALUES (:current_user_id, :content, :idempotency_key)
ON CONFLICT (author_id, idempotency_key) DO NOTHING
RETURNING post_id, author_id, content, created_at, deleted_at;
```

The first request returns a new Post. If no row is returned, it means that this key has been used, and then query the original post:

```sql
SELECT post_id, author_id, content, created_at, deleted_at
FROM posts
WHERE author_id = :current_user_id
  AND idempotency_key = :idempotency_key;
```

If the `content` of the original Post is different from this request, the API returns `409 Conflict`. The same idempotency key cannot be used to create another post with different content.

## Follow and unfollow

```sql
-- Follow: repeated inserts do not duplicate the active pair
INSERT INTO follows (follower_id, followee_id)
VALUES (:current_user_id, :target_user_id)
ON CONFLICT (follower_id, followee_id) DO NOTHING;

-- Unfollow: remove the active pair
DELETE FROM follows
WHERE follower_id = :current_user_id
  AND followee_id = :target_user_id;
```

`CHECK (follower_id <> followee_id)` prevents self-follow. These statements handle immediate duplicates, not reordered commands: a delayed old unfollow could delete a newer relationship. Deduplicate requests across retries or check the expected follow version before applying a change.

Unfollowing removes the current row. Following again creates a fresh `created_at`, so the feed excludes earlier posts.

## Delete your own post

```sql
UPDATE posts
SET deleted_at = now()
WHERE post_id = :post_id
  AND author_id = :current_user_id
  AND deleted_at IS NULL
RETURNING post_id, deleted_at;
```

When no rows are returned, the post may not exist, has been deleted, or does not belong to the current user. The API layer returns `404 Not Found` or `403 Forbidden` depending on the security policy.

[Back to the version guide](README.md)
