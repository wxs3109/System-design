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
Repost(user_id, post_id, created_at, distribution_mode, mode_version)
unique(user_id, post_id)
```

A repost does not copy the original post. Consumers of `RepostCreated`:

- Send a notification to the original author;
- Increment `repost_count`;
- Distribute the original post as a candidate to the reposter's followers;
- Update search and analytics.

FeedItem needs to record `reason = REPOST` and `actor_id` (the reposter) to display "Carol reposted". Rules for a repost candidate:

- **Sort time:** `rank_time` is the repost time (`Repost.created_at`), not the publishing time of the original Post. The candidate from the original author keeps the publishing time.
- **Who receives it:** readers who follow the reposter. `follow_id` is the reader's follow of the reposter, and `followed_at <= rank_time` must hold. The reader does not need to follow the original author. After the reader unfollows Carol, the candidate from Carol is no longer valid.
- **Checks before display:** the repost still exists, the original Post is not deleted, and the reader is allowed to see it.
- **Unique key:** `(user_id, post_id, reason, actor_id)`. The same viewer may receive the same Post through the original author and multiple reposters, and each of these candidates depends on a different follow. So the FeedItem sort key, the Feed Head member and the `follow_id` hash key of the previous version now also include `reason` and `actor_id`. The Author Timeline key also includes `reason`, because an author can repost their own post.

The reposter's own `distribution_mode`, recorded on the Repost when it is created, decides the path: WRITE creates FeedItems for the reposter's followers, READ adds an entry to the reposter's Author Timeline.

Feed Query shows a Post only once. After the checks, keep the valid candidate with the newest `rank_time` inside the snapshot, take the display reason from it and skip the others. Apply the same rule on later pages: skip a candidate if the same Post already had a newer valid candidate.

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
