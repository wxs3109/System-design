# Indexes and query paths

A chat app has 100 million messages in one table. You open chat 7 and want to see its newest 50 messages. Chat 7 has 20,000 of them.

```sql
SELECT message_id, sender_id, sent_at, text
FROM messages
WHERE chat_id = 7
ORDER BY sent_at DESC, message_id DESC
LIMIT 50;
```

The answer has 50 rows. The important question is another one: **how many rows must the database read to find them?**

| Index | What happens | Rows read |
|---|---|---|
| None | Looks at every message in the table | 100,000,000 |
| `(chat_id)` | Finds all messages of chat 7, sorts them, keeps 50 | 20,000 |
| `(chat_id, sent_at, message_id)` | Goes to the newest message of chat 7 and reads the next 50 | 50 |

An index is a second, sorted list. Each entry says where the full row is. Like in a phone book, you do not read from the beginning. You jump close to the name and read on from there. The usual form is a tree (a **B-tree**), and even with 100 million entries it takes only about four steps to reach the right place.

## Query properties

Before you design an index, write down three things about the query:

- **Find by:** `chat_id` equals 7.
- **Order:** newest first, then by ID.
- **How many:** 50.

A good index puts exactly these rows next to each other, in this order.

## Primary Key, Unique Key and Secondary Index

There are three kinds, and they have different jobs:

- **Primary key:** `message_id`. You get this index automatically.
- **Unique key:** for example, the phone number of a user. It also protects a rule. So keep it even if no query uses it.
- **Secondary index:** every other way to find a row, such as the one above. Each one exists for a query.

## Choosing composite index order

An index with several columns is sorted by the first column, then by the second, and so on. A phone book is sorted by last name and then by first name. You can quickly find all people named Lopez. You cannot quickly find everybody named Maria.

So the order of the columns matters. Turn the chat index around, to `(sent_at, chat_id)`. Now the newest messages of *all* chats come first. Chat 7 has 20,000 of 100 million messages. If they are spread evenly over time, only one in 5,000 belongs to it. To collect 50, the database reads about 250,000 entries.

The rule: **first the columns that must be equal, then the columns to sort by.**

- `chat_id = 7` is an equality, so it comes first.
- `sent_at` is the order, so it comes next.
- `message_id` comes last. If two messages have the same time, it decides which one is first.

### When one order is not enough

An index helps with its first columns, but not with later ones alone. In `(chat_id, sent_at)`, "all messages since yesterday" are not next to each other. Each chat has its own piece of them.

It is the same with a relationship. The table `members(chat_id, user_id)` answers "Who is in chat 7?" But "Which chats is Ana in?" starts from the other end. You need a second index, `(user_id, chat_id)`.

And some questions have two ranges: "restaurants between these latitudes *and* between these longitudes". After a range in the first column, the second one is not in order any more. This is a case for a [special index](../10-specialized-indexes/03-spatial-index-cells-and-neighbours.md).

## Covering indexes and base table lookups

The index entry has only the columns of the index, and the address of the row. For 50 messages, the database reads 50 entries and then visits 50 rows in the table to get the texts. These rows can lie in 50 different places.

Sometimes you do not need the row. Suppose that a small window shows only who wrote and when. Then put the sender into the index, too:

```sql
CREATE INDEX messages_by_chat ON messages
  (chat_id, sent_at DESC, message_id DESC) INCLUDE (sender_id);
```

Now the index has everything, and the database can save the 50 visits. This is a **covering index**. Do not put the text into it. The index would become as large as the table.

## Selectivity and scan volume

The app gets two new filters. Is it worth adding each one to the index?

- **Not deleted.** 99 of 100 messages are not deleted. To collect 50, the database reads about 51 entries. The filter hardly removes anything, so the index does not need it.
- **Pinned.** Chat 7 has 20 pinned messages among its 20,000. The database looks for 50, never finds so many, and reads all 20,000. With an index `(chat_id, pinned, sent_at)`, it reads 20.

A condition that leaves only a few rows is called **selective**. A selective condition is worth a place in the index if the query runs often. The other ones save too little for the extra writes and space.

## Sort and Pagination

Ana scrolls back through chat 7 and is now at message 10,000. How do you load the next 50?

**With an offset:** `LIMIT 50 OFFSET 10000`. The database counts past 10,000 entries and then returns 50. It reads 10,050, and each page is slower than the one before.

**With a cursor:** the app sends the time and the ID of the last message that it has.

```sql
WHERE chat_id = 7
  AND (sent_at, message_id) < (:last_time, :last_id)
ORDER BY sent_at DESC, message_id DESC
LIMIT 50;
```

The index jumps directly to this place and reads 50, on every page. The price is that Ana cannot jump to page 200. More about it is in [stable ordering and cursor pagination](../../02-core-concepts/10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md).

## Index maintenance and lifecycle costs

If indexes are so good, why not one for every column? Because every new message must be written into each of them. With five indexes, one message means six writes: the table and five lists. At 2,000 messages per second, that is 12,000 writes.

They also need space. An entry of 40 bytes for 100 million messages is 4 GB per index.

So every index needs a query that uses it, or a rule that it protects. If it has neither, remove it.

To see whether it works, ask the database for its plan with `EXPLAIN ANALYZE`. Do not stop at "the index is used". Compare **rows read** with **rows returned**. If it reads 20,000 to return 50, the index is not the right one. And test with a large chat, not with one that has ten messages.

## Index types and costs

Nearly always, the sorted tree is right. Three questions can use another type:

| Question | Type |
|---|---|
| Only "equals", never an order or a range | Hash index. But the tree does this well, too |
| Which messages contain the word "ticket"? | Inverted index: for each word, a list of messages |
| Which cafés are within 1 km? | [Spatial index](../10-specialized-indexes/03-spatial-index-cells-and-neighbours.md) |
