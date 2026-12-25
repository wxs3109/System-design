# Stable Ordering and Cursor Pagination

## Why sorting by time is not enough

A feed shows two posts per page, newest first. Four posts have been published, two of them in the same second:

| Post | Time |
|---|---|
| D | 10:03 |
| **B** | 10:02 |
| **C** | 10:02 |
| A | 10:01 |

`ORDER BY created_at DESC` says nothing about B and C. The database may put B first now and C first a moment later. Page 1 shows D and B. For page 2, the order is D, C, B, A, so it shows B and A. Ana sees B twice and C never.

So add a second field that is unique. Then there is only one possible order:

```sql
ORDER BY created_at DESC, post_id DESC
```

## Offset pagination under concurrent changes

The simple way to get page 2 is "skip 20, give me 20":

```http
GET /posts?offset=20&limit=20
```

Ana reads page 1, posts 1 to 20. While she reads, a new post appears at the top. All the others move down by one. Now "skip 20" begins with the post that was number 20 before. She sees it **twice**. If a post at the top is deleted instead, all the others move up, and she **misses** one.

It also gets slow. For `offset=100000`, the database reads 100,000 rows and throws them away.

For a small list that seldom changes, such as 200 products in an admin page, offset is fine. And it can do one thing that the next method cannot: jump to page 7.

## Keyset pagination with a cursor

Do not say *how many* rows to skip. Say *where you stopped*: "Give me 20 posts after the one from 10:02 with number p-123."

```sql
SELECT post_id, rank_time
FROM feed_items
WHERE user_id = :user_id
  AND (rank_time, post_id) < (:last_rank_time, :last_post_id)
ORDER BY rank_time DESC, post_id DESC
LIMIT 20;
```

For the first page, leave out the line with `<`. With an index on `(user_id, rank_time DESC, post_id DESC)`, the database goes directly to this place. Page 5,000 is as fast as page 1. New posts at the top no longer matter, because the place is still the same.

The server gives the place to the client as a **cursor**: a short text that the client only sends back.

```json
{ "rankTime": "2026-08-13T10:02:00Z", "postId": "p-123", "queryVersion": 2 }
```

Both sort fields must be in it. With the time alone, you would skip or repeat posts from the same second.

This table contains only the order. The text of the posts is loaded afterwards, and deleted ones or those that Ana may no longer see are left out. So the cursor goes to the last row that you *looked at*, not the last one that you showed.

## Binding a cursor to the query

Ana filters by "photos" and gets a cursor. Then she removes the filter but sends the old cursor. The place now belongs to another list.

So the cursor also contains the filter, the sorting and the user. If something does not fit, start again from page 1. And check on *every* page whether Ana may still see the data.

## Semantics when data changes

What should happen if the list changes while somebody goes through it? There are two honest answers:

| | **Live** | **Snapshot** |
|---|---|---|
| Example | A feed | The list of all invoices for the tax office |
| Each page shows | The state now | The state at the beginning |
| A new entry at the top | Appears after a refresh | Is not included |
| An entry is deleted | It is missing from later pages | It is still included |
| Price | Small | The old state must be kept until the last page |

### Live Pagination

This is right for people who scroll. With a cursor and sort fields that never change, nobody sees an entry twice, and nobody misses one that was there all the time.

### Snapshot Pagination

This is right for exports and sums. If an invoice is added or removed during an export, the sum may fit neither the old nor the new state. So decide at the first page which state you read, and use it until the end. Set a limit, for example one hour, because the old state costs space.

You cannot promise both: "always the newest" and "exactly one fixed list".

## What happens when rankings change?

Now sort by *popularity* instead of time. Ana has read page 1, down to 500 points. Post X had 490 points and would be on page 2. While she reads, it gets 20 likes. Now it has 510. It is above her position, so page 2 does not show it. **She never sees X.** The other way round, a post that falls from 510 to 490 appears twice.

A cursor needs a value that stands still:

- Save the points of this moment for the whole visit, and use them for all pages.
- Or calculate the order once and save it with a fixed `rank_time`.
- Or accept it. The app hides posts that it has already shown. Repeats disappear, but the missed ones stay missed. For entertainment, this is often good enough.

See [News Feed home page read](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/04-home-page-reading-and-feeditem.md#home-feed-read-path).

## Cross-shard pagination

The newest 20 posts of a group are on four shards. Each shard sends its own newest 20. You sort these 80 and show 20. Where does the next page begin?

Of the 20 that you showed, shard 1 gave 11, shard 2 gave 6, shard 3 gave 3, and shard 4 gave none. The other 60 have not been shown yet. So do *not* move each shard forward by 20. If all shards sort by time and an ID that is unique over all shards, one common position is enough: "older than 10:02, p-123". Each shard starts from there. Shard 4 will send the same 20 again, and that is correct.

You wait for the slowest shard on every page. This is why the most frequent list should be on one shard.

## Delivered and read positions

A cursor can also say how far somebody has come in a list that keeps growing. Consider a repair team's task board. Omar adds tasks, and Maya sees them on her phone and her laptop. Omar wants to know whether each task has arrived and whether she has read it.

### Number the items in each stream

Give every board its own numbers: 1, 2, 3 and so on. One place per board gives out the number when it saves the task, as in [large chats](../08-partition-sharding-and-hotspot/05-case-study-and-design-checklist.md#chat-ordering-in-large-conversations).

Then progress is one number: "everything up to 118". A board with 100 members and 3,000 tasks needs 100 such numbers. One mark per member *and* task could mean 300,000.

### Three facts, advanced by different parties

| Fact | Meaning | Who says so | Kept per |
|---|---|---|---|
| **Sent** | The server has saved the task and given it a number | Server | Task |
| **Delivered** | A device has saved the task | That device | Board and **device** |
| **Read** | The person has seen the task | Any of that person's devices | Board and **user** |

None of them proves the next one. A saved task may never reach a laptop that is switched off. A delivered task may stay unread for days.

Delivery is per device, because each device has its own copy. Reading is per person, because Maya should not have to read a task twice.

### A worked example

The latest task is 120. Maya's laptop has been offline.

| Position | Value |
|---|---|
| Delivered to Maya's phone | 120 |
| Delivered to Maya's laptop | 112 |
| Read by Maya | 118 |

- **What does Omar see for task 119?** It reached the phone. If the rule is "any device is enough", he sees "delivered". She has read only up to 118, so it is not "read".
- **How many are unread?** 120 − 118 = 2.
- **The laptop comes back.** It asks for everything after **112**, its *own* position, and gets 113 to 120. If you started from 118, tasks 113 to 118 would be missing on the laptop for ever, although Maya has read them on her phone.

### Move positions forward only

Messages can be repeated or late. Suppose the laptop sends an old "read up to 115" after the phone has said 118. Keep the larger number:

```sql
UPDATE read_positions
SET read_seq = :seq
WHERE board_id = :board_id AND user_id = :user_id
  AND read_seq < :seq;
```

Here nothing changes, and a repetition does no harm.

"Delivered up to 121" means that *nothing before it is missing*. If the phone has 119 and 121 but not 120, it says 119, gets 120, and only then says 121. It says so only after saving.

### A push notification is only a hint

If the app is closed, the server can ask the phone maker's service to show a notification. If this service answers "ok", it has only accepted the request. So never mark a task as delivered because a push was sent. When the app opens, it asks for everything after its own position.

### When a position is the wrong tool

One number cannot say "read 120, but not 117". If people mark tasks in any order, save a mark per task.

## Pagination checklist

- Does the sorting end with a unique field?
- What happens if the list or the filter changes while somebody reads?
- Whose position is it: a device's or a person's?
