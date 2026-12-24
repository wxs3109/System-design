# Specialized indexes

An [ordinary ordered index](../04-index-and-query-path/README.md) finds one key quickly, or reads a range of keys in order. That covers most queries. It works badly when the answer depends on something the key order does not hold.

## Three questions an ordered index answers badly

| Question | Why the ordered index struggles | Lesson |
|---|---|---|
| Which 5 names starting with `ro` are the most popular? | The range is sorted by name, so every match must be read and sorted by popularity | [Prefix index and stored top results](01-prefix-index-and-stored-top-results.md) |
| What is the position of this one item among a million? | The index knows the order but not how many entries come before | [Ranking index and the rank of one item](02-ranking-index-and-rank-of-one-item.md) |
| What is within 1 km of this point? | Closeness needs two coordinates, and a key is sorted by one first | [Spatial index: cells and neighbours](03-spatial-index-cells-and-neighbours.md) |

The three answers share one idea: do part of the work before the query arrives. Store the best results, store counts, or store a cell number for each point.

## When a plain query is enough

Start with the plain query and count the rows it reads. A few thousand rows per request at a low request rate rarely justify a new structure. Also check whether the database you already use has a suitable index type.

A specialized index is usually a [derived view](../05-source-of-truth-and-derived-view/README.md): the facts stay in the main table, and the index can lag behind it or be rebuilt from it. Before adding one, say which query it serves, how late it may be, and how you rebuild it.
