# Feed APIs and error handling

## Posts

- `POST /posts`: Publish a plain text post; the request body contains `content`, and the request header must contain `Idempotency-Key`.
- `DELETE /posts/{id}`: Delete the current user's own posts.

This version does not support images, videos or editing posts.

## Follow and unfollow

- `POST /follows/{userId}`: Follow a user.
- `DELETE /follows/{userId}`: Unfollow a user.

## Home feed

- `GET /feed`: Read the current user's Following Feed.
- Optional query parameter `cursor` specifies the page turning position.
- By default, 20 items are returned and the cursor of the next page is returned.

## Exceptions and availability rules

- Users who are not logged in cannot post, follow, unfollow or delete posts.
- Return an explicit error if the post or user does not exist.
- Deleted posts will no longer be displayed.
- Users cannot follow themselves.
- Repeated follow requests do not create duplicate active relationships.
- A retry with the same `Idempotency-Key` and content returns the original post.
- When the same key carries different contents, `409 Conflict` is returned.
- Returns an empty list instead of an error when the reader follows nobody or there are no eligible posts.
- The client can safely retry when the homepage fails to load.

## Simplifying assumptions

Login authentication, common error format, and basic permission verification are considered existing global capabilities. This version only describes the business semantics specific to News Feed.

[Back to the version guide](README.md)
