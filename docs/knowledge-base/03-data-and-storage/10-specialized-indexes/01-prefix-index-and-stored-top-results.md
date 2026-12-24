# Prefix index and stored top results

A garden shop wants its search box to suggest plant names while the customer types. Each request asks: of all names that start with these letters, which K are searched for most often? The examples use K = 2 and these monthly counts:

| Name | Searches |
|---|---|
| rose | 90 |
| rocket | 75 |
| rosemary | 60 |
| radish | 40 |
| rhubarb | 20 |

## Start with a sorted range

In an ordered index on `name`, all names starting with `ro` sit next to each other. If names compare letter by letter, they lie between `ro` and `rp`:

```sql
SELECT name FROM plants
WHERE name >= 'ro' AND name < 'rp'
ORDER BY searches DESC, name ASC
LIMIT 2;
```

The index finds the range quickly, but the range is sorted by name. The database must read every match to find the two most popular. With 5,000 plants that is at most 5,000 entries, so this query is enough.

With 10 million names, the prefix `r` could match hundreds of thousands. Short prefixes match the most names, and every customer types them first. The same expensive answer is computed again and again, so compute it once in advance.

## A trie with the answer at each prefix

A **trie** is a tree in which each step down adds one letter. Each node stands for one prefix. Walking `r`, then `o`, reaches the node for `ro`, and all names starting with `ro` are below it.

The walk alone does not give the most popular names: you would still visit everything below. So store the top K at each node:

| Prefix | Stored top 2 |
|---|---|
| `r` | rose 90, rocket 75 |
| `ro` | rose 90, rocket 75 |
| `ros` | rose 90, rosemary 60 |
| `roc` | rocket 75 |

A lookup takes one step per typed letter and then reads one short list. The number of names below no longer matters. A map from each prefix to its list gives the same result in one lookup, but repeats more text.

### Building from the bottom up

Build the trie in a background job, not while customers type:

1. Count completed searches per name over a chosen period.
2. Put the names and counts into the trie.
3. Visit children before parents. At each node, merge the children's lists, add the node's own name if it is a complete name, and keep the best K. Use one fixed order everywhere: count, then name for ties.

At `ro`, the child `roc` offers rocket 75, and the child `ros` offers rose 90 and rosemary 60. The best two are rose and rocket.

Is it safe to forget rosemary here? Yes. Two better names start with `ro`, and both also start with `r`. So rosemary cannot be in the top 2 for `r` either. In general, a name dropped from a child's list already has K better names in that child alone, so the parent never needs it.

If there are too many searches to count them all, count a fixed random share, for example 1 in 10. The job reads less data, and names with many searches keep almost the same order. The price is accuracy: names with similar counts can swap places, and rare names can disappear.

## Replace the whole version

Now suppose rose falls from 90 to 50. The list at `ro` was rose and rocket. It should become rocket 75 and rosemary 60, but rosemary is not in that list, so the node must be merged again from its children. The same repair is needed at every prefix of `rose`, while other customers are reading.

It is simpler to treat the trie as read-only:

1. Build a new version offline.
2. Check it: the size is plausible and a few known prefixes give sensible answers.
3. Load it beside the old one, then switch readers to it in one step.
4. Keep the old version for a quick return.

The price is freshness: a new name waits for the next build. If that is too slow, keep a small separate list of fast-rising names and merge it with the stored list when answering.

Removing an offensive name must not wait for a build. Store more results than you show, for example 10 for a list of 5, and check a small block list on each answer.

## Memory

One million names of 20 letters create at most 20 million nodes. If each node stores 10 IDs of 8 bytes, the lists alone need up to 1.6 GB, while the names are only about 20 MB of text. Names share prefixes, so the real number is lower: measure it. To save memory, store IDs instead of names, leave out very rare names, or stop at a maximum prefix length and use the sorted range for longer prefixes, which match few names. During a switch, both versions must fit.

If one server cannot take the traffic, first add copies of the whole trie. [Split it by prefix range](../../02-core-concepts/08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md#routing-strategies) only when it no longer fits, and choose the ranges from measured traffic because letters are not equally popular.

## Fewer requests from the client

- **Wait for a short pause.** This is called *debounce*: send a request only when typing stops for a moment. The pause is part of the [time the customer waits](../../02-core-concepts/02-latency-throughput-and-tail-latency/03-latency-budget-deadline-and-critical-path.md), so keep it short.
- **Ignore late answers.** The answer for `ro` can arrive after the customer has typed `ros`. Show an answer only if its prefix equals the current text.
- **Reuse the answer for the same prefix**, for example after a backspace. Do not filter a shorter prefix's list: filtering rose and rocket by `ros` leaves only rose and misses rosemary. Filtering is safe only if the shorter list was complete.
- **Cache short prefixes.** There are only 26 one-letter and 676 two-letter prefixes, 702 in total, and they receive a large share of requests. Keep their answers for a short time close to the client. A removed name can stay visible until that copy expires, so choose the time from the removal deadline.

## Limits

A trie matches the beginning of the text only. For a word in the middle, or for typing errors, use a text search index: an *inverted index* maps each word to the items that contain it.

You may not need to build the trie yourself. Some search engines include a **completion suggester**, a ready-made structure for prefixes with a weight per name. If you already run such a search engine, that is less work. Your own trie gives more control over memory, over switching versions and over the ranking, but you must build and operate it.

For a small list or a low request rate, keep the sorted range.
