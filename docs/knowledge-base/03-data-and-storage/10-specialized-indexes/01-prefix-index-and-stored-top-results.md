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

Build the trie in a background job, not while customers type. Count the searches of each name first. Then fill the lists from the bottom: each node takes the lists of its children, adds its own name if it is a complete one, and keeps the best two.

At `ro`, the child `roc` offers rocket 75, and the child `ros` offers rose 90 and rosemary 60. The best two are rose and rocket. Rosemary is dropped, and that is safe. Two better names start with `ro`, and both also start with `r`. So rosemary cannot be among the best two for `r` either.

## Replace the whole version

Rose falls from 90 to 50. The list at `ro` was rose and rocket. Now it should be rocket 75 and rosemary 60, but rosemary is not in that list. The same repair is needed at `r` and `ros`, while other customers are reading.

It is simpler never to change the trie. Every night, build a new one beside the old one, check a few prefixes, and then switch all readers to it in one step. If something is wrong, switch back.

The price: a new name waits until the next night. One thing cannot wait. If a name is offensive, it must disappear at once. So check a small block list on each answer, and store ten results for a list of five, so that the list stays full.

## Memory

One million names of 20 letters create at most 20 million nodes. If each node stores 10 IDs of 8 bytes, that is up to 1.6 GB, although the names are only 20 MB of text. It still fits on one server. To save memory, store lists only for the first five letters. Longer prefixes match few names, and the sorted range is quick enough for them.

If one server cannot take the traffic, add copies of the whole trie.

## Fewer requests from the client

- **Wait for a short pause.** Send a request only when the customer stops typing for a moment. This is called *debounce*.
- **Ignore late answers.** The answer for `ro` can arrive after the customer has typed `ros`. Show an answer only if it belongs to the current text.
- **Cache short prefixes.** There are only 702 prefixes with one or two letters, and they get a large share of the requests. But do not make the answer for `ros` out of the two names you got for `ro`. Other names that start with `ros` may be missing there.

## Limits

A trie finds only the *beginning* of a text. For a word in the middle, or for typing errors, use a [search engine](../03-storage-type-and-selection/README.md). Many search engines also have a ready-made structure for prefixes. If you already run one, use that.
