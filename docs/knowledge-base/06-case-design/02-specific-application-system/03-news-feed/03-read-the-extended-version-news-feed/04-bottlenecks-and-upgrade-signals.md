# Bottlenecks and upgrade signals

## What improves?

- Write traffic and homepage read traffic no longer compete for the same batch of database resources.
- API and read replicas can be scaled horizontally.
- Popular Post text and repeated first-screen reads gain cache benefits.
- The system still maintains the simplicity of synchronous writes and relational database transactions.

## What remains expensive?

Cache misses still require a join. Personalized results have limited reuse, so estimate the work per miss before adding more cache capacity.

Let $m$ be cache misses per second, $a$ the mean number of authors per missed request and $p$ the mean posts scanned per author.

$$
\text{candidate rows per second} \approx m \times a \times p
$$

## When to introduce asynchronous indexing

- After adding read replicas, the CPU time for a single feed query continues to increase.
- Feed latency P99 for readers who follow many authors is significantly higher than that of ordinary users.
- A cache miss or Redis failure can quickly exhaust the entire Read Replica capacity.
- Repeatedly identifying the same eligible posts dominates database cost.

Move repeated work off the request path in stages. First validate asynchronous indexes while the join still serves readers. Only then switch to precomputed FeedItems.

[Next: News Feed: asynchronous indexing](../04-asynchronous-index-version-news-feed/README.md)

[Back to the version guide](README.md)
