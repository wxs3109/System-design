# URL Shortener: Case review

## Design question

Can a cached redirect stop within 60 seconds of a disable even if a purge fails?

[Scope](README.md) · [Worked design](01-url-shortener-the-main-line-of-progressive-design.md) · [Practice](02-url-shortener-review-and-practice.md)

## What the main line keeps

| Pressure | Mechanism |
|---|---|
| Two creators can choose the same code | Allocate disjoint ID ranges and enforce uniqueness on insert |
| One million redirects per second, concentrated on popular links | Use cache-aside, negative caching and a CDN |
| About 150 billion records | Shard by short code |
| A disable must take effect within 60 seconds | Bound freshness across layers, purge cached redirects and use temporary redirects |
| Click logging can delay redirects | Aggregate events asynchronously |
| Anonymous creation invites abuse | Apply rate limits and check target URLs |

## What is isolated

- [Short-code generation](optional/optional-short-code-generation.md): collision math, block allocation, keyed permutation.
- [Disable and the stale-cache window](optional/optional-disable-and-stale-cache-window.md): the race windows of disable and the deny list.

## What is left out on purpose

Full analytics, mutable links, branded domains, multi-Region writes, cold tiering: see [Parking Lot](PARKING-LOT.md). Product feature comparisons of commercial shorteners are not included.

## Completion judgment

A learner who can derive the map from the single table, pick and defend a code-generation strategy, and bound every stale layer for a disable has finished this case.
