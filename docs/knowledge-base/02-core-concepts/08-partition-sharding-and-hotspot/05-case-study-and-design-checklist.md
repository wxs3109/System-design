# Sharding Case Studies and Design Checklist

Four systems, the same three questions: what is the key, what does it make easy, and what does it make hard?

| System | Key | Easy: one shard | Hard |
|---|---|---|---|
| News Feed | `viewer_id` | Read my feed | One post is written to many shards |
| Chat | `conversation_id` | Order the messages of one chat | Very large groups |
| Tickets | `show_id` | Sell each seat once | A famous band |
| Platform for companies | Customer, by a list | Move one customer | Reports over all customers |

## News Feed: partition the inbox by viewer

People open their feed far more often than they post. So the read must be cheap: all entries of one viewer are on one shard, already sorted, and the next page comes from there as well.

The write pays for it. A post from somebody with 300 followers becomes 300 entries on many shards. A queue does that in the background. For a singer with 30 million followers, it would be 30 million writes for one photo. So do not write them. Add the singer's newest posts when somebody *opens* the feed. See [News Feed sharding](../../06-case-design/02-specific-application-system/03-news-feed/01-news-feed-progressive-design-mainline.md#what-may-be-lost-and-the-whole-picture).

## Chat: ordering in large conversations

In a chat, everybody must see the messages in the same order. If all messages of one conversation go to one shard, this shard gives them numbers 1, 2, 3, and the question is settled.

A group with 100,000 members does not break this. 50 messages per second are easy to *number*. The expensive part is *delivering* them: $50\times100{,}000=5$ million deliveries per second. So separate the two. One shard gives the numbers, and many servers deliver at the same time.

## Ticket booking: protect seat ownership under contention

The key is the show, because two people who want seat 12 must meet in one place. When a famous band starts its sale, all buyers hit one shard. Here you cannot simply split:

| Idea | Problem |
|---|---|
| Two shards sell all seats, and compare later | Seat 12 is sold twice |
| Each shard sells one part of the hall | Works, but four seats across the border need two shards |
| **A waiting room in front** | People wait, and the shard gets only as many as it can handle |

So let people wait *before* they reach the shard, and give a very large show its own shard. The seat map may come from a cache. The sale itself may not. If the shard cannot be reached, sell nothing until it is clear who owns the seats.

## Multi-tenant platform: routing tenants to cells

Companies differ by a factor of a thousand. A hash would put three giants on the same shard by chance. So use a list: customer → cell. Many small customers share a cell, and a giant gets its own.

When a customer grows, move it with the [steps from lesson 3](03-rebalancing-migration-and-failure.md#online-migration-protocol): copy, catch up, stop the writes, finish, switch. The old cell must refuse late requests. See [Multi-tenant Platform](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md).

## Common mistakes

| You hear | What is wrong | Better |
|---|---|---|
| "We hash the user, so the load is even" | The *users* are even. One of them may cause half of the load | Measure the busiest keys |
| "We add a machine, and it gets faster at once" | First the data has to be copied, and this costs *extra* work | Add machines before you are full |
| "Each shard has a unique index on the email" | Two shards can both accept the same address | One place per address |
| "We ask all shards at the same time, so it is as fast as one" | You wait for the slowest | A second table for this question |
| "During the move we write to both" | One write fails, and nobody notices | One writer, and a log |
| "We split the hot counter, so the problem is gone" | Reading the total now costs more | Say how old the total may be |

## Sharding design checklist

- Which limit of one machine do we hit? Which number shows it?
- How many shards does each of the three most frequent requests ask?
- What must be decided in one transaction? Is it on one shard?
- Which single key could become too large or too busy?
- Where do we check that something exists only once?
- How does a server learn that a partition has moved, and what does the old machine do with a late write?
- Can a move be stopped and continued?
