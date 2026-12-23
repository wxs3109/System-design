# Replies, threads, reposts and quotes

## Reply

Reply is the new Post:

```text
post_id = R3
conversation_id = P1
reply_to_post_id = R2
```

`conversation_id` allows the system to quickly locate the entire session; `reply_to_post_id` retains the direct parent-child relationship.

## Conversation Store

You cannot recursively query the session from the entire Post Store table every time. Maintain derived Conversation Index:

| Partition key | Sort key | Value |
|---|---|---|
| `conversation_id` | `created_at, post_id` | parent_id, author_id, visibility, deleted |

The detail page usually does not display the entire tree at once. The read strategy is:

1. First take the root Post and the ancestor chain of the current focus;
2. Get the direct reply near the focus;
3. Select several branches based on quality and interaction;
4. Use cursor on deep branches to continue loading.

## Thread

A thread is a sequence of posts in which the author replies to their own earlier posts. Optional thread metadata can preserve an explicit order or let the author publish a draft sequence together.

Each post in a batch has its own `post_id`. Define what happens on failure: either all posts become visible atomically, or the first N are published and the author can retry the rest.

## Repost

Repost is a relation:

```text
Repost(user_id, post_id, created_at)
unique(user_id, post_id)
```

A repost does not copy the original post. Consumers of `RepostCreated`:

- Send a notification to the original author;
- Increment `repost_count`;
- Distribute the original post as a candidate to the reposter's followers;
- Update search and analytics.

FeedItem needs to record `reason = REPOST` and `actor_id` to display "Carol reposted". The same viewer may receive the same Post through the original author and multiple Reposters. Feed Query must remove duplicates by post_id and select the display reason.

## Quote Post

Quote is a new Post with `quoted_post_id`, with its own text, media, Like, Reply and distribution lifecycle.

Delete semantics:

- The Quote author deletes their post: the entire Quote disappears.
- The original Post is deleted or does not have permission to view: Quote author's comments can be retained, but the quote card is displayed as unavailable.
- Do not copy the original text in Quote, otherwise the content may still be leaked after the original author deletes it.

## Reply Policy

Check the current policy of the root Post before creating a Reply:

- everyone;
- accounts followed by author;
- mentioned users;
- no replies.

Policy judgment requires author relationships, mention lists, block/mute and visibility. It's an authorization check and shouldn't be relied upon solely on front-end hidden buttons.

## Popular conversations

A single viral post may have millions of replies. The Conversation Index must be partitioned by conversation_id before adding buckets to avoid hot spots in a single physical partition; the reading layer searches the buckets in parallel and then merges them according to the sorting rules.

[Back to the version guide](README.md)
