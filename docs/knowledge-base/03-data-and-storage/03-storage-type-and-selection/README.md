# Choosing storage by access pattern

A website sells used bicycles. It has 500,000 ads of about 2 KB, and at the busiest hour 300 of them are opened per second. In an interview, somebody says: "For so much data we need NoSQL."

Do the numbers first. 500,000 × 2 KB = 1 GB. That fits into the memory of a laptop. 300 simple reads per second are easy for one ordinary database. Nothing here asks for anything special.

## Relational databases

So begin with a relational database, such as PostgreSQL or MySQL. It is the best first choice, because it can do three things that are hard to add later:

- **Several changes together.** The bicycle is marked as sold and the order is saved, or neither.
- **Rules.** One bicycle can have at most one paid order. The database refuses the second.
- **New questions.** Next month, somebody wants all red bicycles below €200. You write a query and perhaps add an index. The tables stay as they are.

You need a reason to leave it. The reason is always a *question that it answers badly*:

| The site needs | Why it is hard here | Kind of store | Examples |
|---|---|---|---|
| 5 million photos of 3 MB | 15 TB of bytes that nobody searches | Object storage | Amazon S3, Azure Blob Storage |
| "Light gravel bike for children", best match first | Words in a text, sorted by how well they fit | Search engine | Elasticsearch, OpenSearch |
| Sales per city over five years | Reads millions of rows for a few numbers | Analytical storage | BigQuery, Snowflake |
| The login of each visitor, 50,000 times per second | One tiny lookup, very often | Key-value store | Redis, DynamoDB |

In each row, look at the first column. The need comes first, and the kind of store follows from it.

## What the other kinds give and take

Every other kind is very good at one thing, because it gave up another. Always know both.

**Key-value store.** You have the key, and you get the value. That is all, so it is fast and easy to spread over many machines. *The price:* for "all visitors from Berlin", it must read everything. Use it for logins, counters and shopping carts.

**Document store,** such as MongoDB. One document holds everything about one thing, and each can have different fields. A bicycle has a frame size, a lamp has a brightness. *The price:* rules between documents are weaker or slower. And first check whether a JSON column in your relational database is enough.

**Wide-column store,** such as Cassandra. It takes very many writes on many machines, and reads one piece in order: "the last 50 messages of chat 7". *The price:* you choose the key for exactly this question. For another question, you store the data a second time in another order.

**Search engine.** It keeps a list for each word: "gravel" is in ads 12, 80 and 311. This is called an **inverted index**. *The price:* it is a copy, and it is a little late. Before you show an ad, check that it still exists.

Two more kinds answer rarer questions. A **time-series store** keeps measurements, such as the temperature every ten seconds, and deletes old ones cheaply. A **graph database** follows many connections in a row: "friends of friends of friends". One step, "who follows me?", needs only an index.

## When to add another store

To find ads with the word "gravel", the site reads the text of all 500,000 ads. This takes four seconds. The target is half a second. Is it time for a search engine?

Not yet. First try what you already have. PostgreSQL can keep an index of words, too. With it, the same search takes 0.2 seconds. The problem is solved, and nobody has to run a second system.

Two years later there are 20 million ads. People type "gravle" and expect to find "gravel". The best match should come first, in five languages. *Now* the database cannot reach the target, and you have measured it.

A second store costs more than its bill. Before you add it, write three sentences:

1. **Who is right?** The ads table. The search engine has a copy.
2. **How late may it be?** A new ad can be found after one minute. A deleted ad is never shown.
3. **What if it is lost?** We build it again from the ads table. Until then, people can browse by category.

In an interview, answer in the same form: the need, the simplest store that meets it, and its limit. "Orders go to PostgreSQL, because the bicycle and the order must change together. With 1 GB of ads and 300 reads per second, one machine is enough. If writes grow beyond one machine, I would split by seller."
