# Event Ordering and Logical Clocks

## Which events must be ordered?

"All events must be in order" sounds safe. The usual way is one place that gives a number to every event in the company. This place becomes slow, and everything stops if it fails.

So ask: for which events would a wrong order do *harm*?

| Events | Harm if the order is wrong? |
|---|---|
| Order 7: paid, then cancelled | Yes. The customer gets goods for a cancelled order |
| Order 7 and order 8 | No. They have nothing to do with each other |
| Two likes for the same photo | No. The sum is the same |
| Ana's question and Ben's answer in one chat | Yes, for the readers |
| Two different chats | No |

**Order what belongs together, and only that.** One order, one chat, one document. Each has its own numbers: 1, 2, 3. A million such small rows can work at the same time.

## Happens-before

Clocks cannot tell the order for sure. What can? There are only three cases in which A certainly came before B:

1. The same process did A and then B.
2. A is the sending of a message, and B is its arrival.
3. A chain of these leads from A to B.

We say: A **happens before** B. If there is no chain in either direction, the two are **concurrent**. That does not mean "at the same moment". It means that *neither could know about the other*.

An example with Ana, Ben and Cal:

| Event | |
|---|---|
| A | Ana writes: "Who has the key?" |
| B | Ben *reads this* and answers: "I do" |
| C | Cal, who is offline, writes: "Good morning" |

A happens before B, because Ben's answer needed Ana's message. C and B are concurrent. It does not matter in which order you show those two. But an answer before its question is wrong.

## Sequence numbers

The simplest tool: *one* place gives out numbers for *one* thing. Payment 9 has version 7 (`PROCESSING`), then version 8 (`SUCCEEDED`). If version 7 arrives after 8, ignore it.

Look at gaps, too. You have 7, and 9 arrives. If each message contains the whole state, take 9. If it contains a change that builds on 8, wait for 8 or ask for it.

Numbers from different sources cannot be compared. Position 500 in partition 1 is neither before nor after position 400 in partition 2.

## Logical clocks and version vectors

What if there is no single place that gives out numbers, because phones and servers work alone? Then each one counts for itself.

### Lamport clocks

Everybody has a counter. Add 1 for each event, and send the counter along with every message. The receiver jumps ahead if the other counter is higher:

$$
L_{new}=\max(L_{own},L_{received})+1
$$

| | Counter |
|---|---|
| Ana writes her question | Ana: 1 |
| Ben receives it: max(0, 1) + 1 | Ben: 2 |
| Ben answers | Ben: 3 |
| Cal writes "Good morning" | Cal: 1 |

The question has 1 and the answer 3. If A happens before B, A always has the smaller number. So sorting by this number never puts an answer before its question.

**It does not work the other way round.** Cal's 1 is smaller than Ben's 3, but Cal's message did not cause anything. A Lamport number gives you *an* order without contradictions. It does not tell you whether two events were concurrent.

### Vector clocks and version vectors

If you need to know that, keep one counter *per participant*. A document is edited on a phone and on a laptop. The version is `(phone, laptop)`:

| Version | Compare with (2, 1) |
|---|---|
| (3, 1) | Nowhere smaller, once larger. It is **newer**, so take it |
| (1, 1) | It is **older**, so ignore it |
| (1, 2) | Phone smaller, laptop larger. Neither knew the other. This is a **conflict** |

In the third case, keep both, and join them or ask the user. The price: the list grows with the number of participants. For three copies in a database it is short. For a million phones it is not.

## Last-write-wins and lost updates

The simple rule for conflicts is **last write wins**: keep the change with the later timestamp. It is easy to build, but look at what it costs. With different clocks, the *older* change can win. And even with perfect clocks, one of two concurrent changes disappears, and nobody gets a message.

That is fine for "light or dark theme". It is not fine for a balance. There, save each change as an entry, and add them up.

## Message ordering boundaries

"We use a queue with ordering, so everything arrives in order." But a consumer that handles several messages in parallel can finish the second one first. So let the destination check the version, too. The queue makes a wrong order *rare*. The check makes it *harmless*.

## A late update after deletion

One case needs special care. A post has three versions: created (1), changed (2), deleted (3). The feed gets them in this order:

| Arrives | If the feed simply removes deleted rows | If the feed keeps a marker |
|---|---|---|
| Created, 1 | Post is visible | Post is visible |
| Deleted, 3 | Row is gone | Row says "deleted, version 3" |
| Changed, 2 | "Unknown post, so create it." **It is back** | 2 is older than 3, so ignore it |

The marker is called a **tombstone**. Keep it as long as an old message can still arrive, including replays from the dead-letter queue. See [Deletion and Consistency](../../06-case-design/02-specific-application-system/03-news-feed/01-news-feed-progressive-design-mainline.md#deleted-not-followed-any-more-and-just-followed).

## Cost of wider ordering

Suppose one place can give out 10,000 numbers per second. If the numbers are per order, the orders can be spread over ten such places, and you get 100,000. If *all* orders share one sequence, the limit stays at 10,000, no matter how many servers you buy.

So if somebody asks for one order over everything, ask what it is for. Often "per customer" is enough.
