# News Feed: Progressive Design Mainline

We follow one post: Mia writes "Snow!", and Ben opens his feed.

## One question to the database

Start with two tables:

| post | author | time | text |
|---|---|---|---|
| 9001 | mia | 17:02:30 | Snow! |

| who | follows |
|---|---|
| ben | mia |
| ben | luna |

Ben's feed is one question:

```sql
SELECT p.* FROM posts p JOIN follows f ON p.author = f.follows
WHERE f.who = 'ben'
ORDER BY p.time DESC, p.post DESC LIMIT 20;
```

With an index on `(author, time)`, count roughly one look into the index for each of Ben's 200 people. Then the posts are put together by time. For a small network with some thousand users, this is fast, always right, and **finished**. If Mia deletes her post, it is gone. If Ben stops following her, it is gone, too. Do not build more until you need it.

When do we need more? Calculate:

```text
500 million people × 10 = 5 billion feeds per day ≈ 58,000 per second
58,000 × 200 people     = 11.6 million looks into the index per second
```

And this is only the average. In the evening, it is perhaps three times as much. That is far too much for one database.

## Prepare the list before Ben asks

Look at what we do. Ben opens his feed ten times per day. Each time, we collect the same posts of the same 200 people again. That is wasted work.

So turn it around. When Mia writes a post, we put its number into a **ready list for each person who follows her**. When Ben opens the app, we only read his list.

| list of | time | post |
|---|---|---|
| ben | 17:02:30 | 9001 |
| ben | 17:01:12 | 8977 |

```mermaid
flowchart LR
    M["Mia: Snow!"] --> D[("Posts")]
    D --> Q["Queue"] --> W["Writers"]
    W -->|"9001"| L1["List of Ben"]
    W -->|"9001"| L2["List of Ana"]
    W -->|"9001"| L3["… 200 lists"]
    B["Ben opens the app"] --> L1
```

Is this really less work? Count it:

| | Work per second |
|---|---|
| Collect when reading | 58,000 feeds × 200 people = **11.6 million** |
| Prepare when writing | 5,800 posts × 200 followers = **1.2 million** |

Ten times less. And, more important: Ben does not wait for it. His feed is *one* look at *one* list. The work was done before, in the background.

Some details:

- The list has only **numbers**, not the texts. The texts are read from the posts, mostly from a cache.
- A list has at most 800 posts, with 20 bytes for each. That is 16 KB for each person, and 8 TB for 500 million people. This fits into the memory of some hundred machines.
- People who have not come for a month get no list. When one of them comes back, we make the list with the question from the first page.
- Mia gets her answer as soon as the post is saved. The post and the note "put it into the lists" are saved together, with an [outbox](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md). So no post is forgotten. After some seconds, it is in all the lists.

## An account with 30 million followers

Ben also follows Luna, a singer. So do 30 million other people. She writes "New song tonight!"

Now one post means 30 million lists. Our writers normally do 1.2 million per second. If they do nothing else, this takes **25 seconds**, and in this time all other posts wait. If five stars write at the same time, Mia's snow has melted.

But for Luna, the other way is cheap. Her newest posts are the same for everybody. So for accounts with more than, let us say, 100,000 followers, we **do not write into the lists**. Ben's feed is now put together from two parts:

```mermaid
flowchart LR
    B["Ben opens the app"] --> A["His ready list<br/>(197 normal people)"]
    B --> C["Newest posts of Luna<br/>and 2 other stars"]
    A --> M["Sort by time,<br/>take 20"]
    C --> M
```

Ben follows perhaps three such accounts. So it is one look at his list, and three looks at Luna's kind. These three are asked for all the time, so they are in the cache.

What if an account grows over 100,000? From this moment, its new posts are no longer written into the lists. The old ones are still there. For some time, a post can come from both parts. So take each number only once.

This is the main idea of this case: **prepare the work for the many small accounts, and collect it for the few big ones.** Neither way alone is good for all.

## The next page

Ben has seen 20 posts and scrolls down. What do we ask now?

"Skip 20, then give me 20" is wrong. While Ben was reading, somebody wrote a new post. It is at the top now, and all others moved down by one. So Ben sees the last post of page one again.

So do not count. Say **where you stopped**: "The last one that I saw was from 17:01:12, number 8977. Give me 20 that are older."

```sql
WHERE (time, post) < ('17:01:12', 8977)
ORDER BY time DESC, post DESC LIMIT 20
```

Why the number, too? Two posts can have the same time. With the time alone, one of them could be lost between two pages. The pair is always different.

New posts do not disturb him any more. They wait at the top, until he pulls down for a new feed.

And after the 800 posts of the list? Very few people scroll that far. For them, we ask the slow question from the first page.

## Deleted, not followed any more, and just followed

The list was made in advance. So it can be wrong when Ben opens it. Three cases:

**Mia deletes her post.** Its number is in 200 lists. We do not look for all of them. When Ben opens his feed, we read the posts for his numbers. For 9001, we find "deleted" and leave it out. To have 20 posts anyway, we take 30 numbers from the list, and more if this is not enough.

The text of the post may still be in the cache. So when a post is deleted, delete it from the cache as well. And no copy lives longer than a minute there.

**Ben stops following Mia.** Her numbers are still in his list. So we also check each author: does he follow her *now*? If not, leave the post out. The program can clean up the list later.

**Ben begins to follow Ana.** Her posts are not in his list yet. In the background, we take her newest 20 posts and sort them into the list. A few seconds later they are there.

There is one rule behind all of this: **the list is only a suggestion. The posts and the follows decide.**

One more thing. Ben writes a post himself and looks at his feed. If it is not there, he thinks that it is lost, and writes it again. So his app shows his own new post at once, before it is in any list.

## What may be lost, and the whole picture

The data has two kinds, and they need different care:

| | Lost? | So |
|---|---|---|
| Posts, follows | Nobody can write them again | Copies in several places, and a backup |
| Lists, cache | Can be made again from posts and follows | One copy may be enough |

If a machine with lists breaks, make a new list when its owner opens the app. But a million people may come at once. So let only as many through as the database can handle, and show the others the posts of a few seconds later.

**How do we cut the data?** Posts by author, because we ask "the newest of Luna". Lists by reader, because we ask "the list of Ben". The follows we need in both directions: "Whom does Ben follow?" and "Who follows Mia?" So we save them twice.

**A program deletes a million posts by mistake.** Copies do not help, because they delete the posts, too. For this, we need a [backup from the past](optional/optional-bringing-back-deleted-posts.md).

What do we watch? How old is the oldest post that is not in all lists yet. Our promise is one minute.

### Say it in two minutes

> "A small network needs only one query: the newest posts of all the people whom I follow. With 58,000 feeds per second and 200 people each, this is too much work.
>
> So we prepare a list for each person. When somebody writes, the number of the post goes into the lists of the followers, through a queue. Opening the feed is then one look.
>
> For a star with 30 million followers, this is too much writing. So accounts with more than 100,000 followers are not written into lists. Their newest posts are read from the cache and sorted in.
>
> The next page starts after the last time and number that were seen. The list is only a suggestion: when reading, we leave out deleted posts and people who are not followed any more.
>
> The lists can be made again from posts and follows. So these two get copies and backups, and the lists do not.
>
> The price: a new post needs some seconds, and we have two ways that must fit together."
