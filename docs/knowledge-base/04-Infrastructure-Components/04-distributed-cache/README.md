# Distributed Cache

A sports shop shows a product page 10,000 times per second. For each page, the database works for 20 ms. It cannot do more than 3,000 per second.

But most people look at the same few hundred shoes. The answer is the same each time, so why calculate it again? Keep it in memory, in a place that all servers can reach: a **distributed cache**. Reading from it takes about 1 ms.

```mermaid
flowchart TD
  A[Shop server] -->|1. Is product 42 there?| C[Cache]
  A -.->|2. Only if not| D[Database]
  A -.->|3. Save it for the next one| C
```

If the cache has the answer, this is a **hit**. If not, it is a **miss**. With 95% hits, the database gets only 5% of 10,000, which is 500 per second.

## When does a cache help?

Ask three questions:

1. **Is the same thing read again and again?** A page that is read only once is never a hit.
2. **May it be a little old?** A product text may be five minutes old. The number of shoes left, at the moment of paying, may not.
3. **Is reading it slow or too much for the database?** If not, you only have one more thing that can break.

### What you can rely on

Treat the cache as a helper with a bad memory. It is fast, but it may **forget** anything at any time, and it may give you an **old** answer.

So the truth stays in the database. If the cache lost everything tonight, the shop would be slow for some time, but no order would be gone.

Redis, a common product, can also keep things that are *not* a copy, for example who is signed in. That is fine, but then "forget" means something else: a thousand people are signed out. Ask for each use what happens if it is lost.

## The key and the value

Each entry has a name, the **key**. A bad key gives wrong answers:

```text
product:42            too little: in which language?
product:v3:de:42      version 3, German, product 42
```

Everything that changes the answer belongs in the key. If the language is missing, a German customer gets the French text, just because a French customer came first.

The `v3` is for you. When a new version of your program adds a field to the entry, use `v4`. The old entries are not read any more, and they disappear by themselves.

And things that are only for one person need this person in the key: `cart:user-7`. If you forget it, Ben sees Ana's cart.

## TTL, eviction and memory limits

An entry can disappear for two reasons.

**Its time is over.** You save an entry with a **TTL** (time to live), for example 300 seconds. After that, it is gone, and the next reader takes a new one from the database.

How long should it be? Look at both sides, for one product that is read 100 times per second. Each time it runs out, one server reads it again:

| TTL | Database reads for it | How old can it be? |
|---:|---|---|
| 1 second | 1 per second, already 100 times fewer | 1 second |
| 5 minutes | 1 in 5 minutes | 5 minutes |
| 1 day | 1 per day | A day. The new price is not shown |

So ask the business: "how old may the price on the page be?" Do not simply take the largest number. If the price must change at once, also delete the entry when you change the price. This is in [the cache read path](../../05-general-design-patterns/01-cache-read-path/README.md).

**The memory is full.** The cache then throws something out, even if its time is not over. This is called **eviction**. The most common rule is **LRU**, least recently used: throw out what nobody has read for the longest time.

How much memory do you need? Not for all products. The shop has 2 million products, but 100,000 of them get nearly all the readers. With 2 KB each, that is only 200 MB. Take some more, because the cache also needs space for keys and lists. If you see many evictions *and* fewer hits, it is too small.

### One trap: all at the same time

At midnight, you fill the cache with 100,000 products, all with a TTL of one hour. At 1:00, all of them are gone in the same second, and the database gets everything. So add a random part: 60 minutes plus 0 to 10. Then they run out one by one.

## Cache failures and fallback limits

One day the cache does not answer. The simple idea is to read from the database. But look at the numbers:

| | Requests per second | The database can do |
|---|---:|---:|
| Normal, 95% hits | 500 | 3,000 |
| Cache is gone | **10,000** | 3,000 |

The database would break as well, and then *nothing* works. The cache was not only fast. It was holding back a flood.

So decide before it happens:

- **Wait only a short time** for the cache, for example 50 ms. A slow cache is as bad as a dead one.
- **Limit the reads from the database.** Let 2,000 per second through, not more.
- **Have something simple for the others:** a page with fewer details, or "please try again in a minute".

### One shoe that everybody wants

A cache usually has several machines, and each entry is on one of them. A famous player wears shoe 42, and now this one page gets 50,000 requests per second. All of them go to one machine, while nine others have nothing to do. More machines do not help, because shoe 42 is still on only one.

The way out: let each shop server keep shoe 42 in its own memory for one second. With 40 servers, the cache gets only about 40 requests per second for it.
