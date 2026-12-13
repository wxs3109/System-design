# URL Shortener: Case review

## Conclusion

The case was a short outline (portrait, functional boundary, NFRs, topics). It is now a full case with one main line, a review, two optional deep dives and a Parking Lot. All original decisions are kept: Read-heavy Lookup archetype, availability → latency → abuse priority, 1 M redirects/s and 10 k creates/s peaks, bounded stale cache of 5 min, 60 s stop for disables, no conflicting mappings, and the original key patterns. The original interview question "global low latency, permanent links and forced deletion" is answered by the CDN + 302 + deny-list design and the Parking Lot multi-Region entry.

Default path:

```text
README → 01 main line → 02 review and practice → stop
```

## What the main line keeps

```text
One table
→ code generation without collisions or enumeration
→ Cache-Aside + Negative Cache + single-flight
→ in-process LRU + CDN, 302 over 301
→ shard by code
→ disable bound per cache layer + deny list
→ asynchronous click log
→ rate limit, safety check, open-redirect rules
```

## What is isolated

- [`optional/optional-short-code-generation.md`](optional/optional-short-code-generation.md): collision math, block allocation, keyed permutation.
- [`optional/optional-disable-and-stale-cache-window.md`](optional/optional-disable-and-stale-cache-window.md): the race windows of disable and the deny list.

## What is left out on purpose

Full analytics, mutable links, branded domains, multi-Region writes, cold tiering: see [Parking Lot](PARKING-LOT.md). Product feature comparisons of commercial shorteners are not included.

## Completion judgment

A learner who can derive the map from the single table, pick and defend a code-generation strategy, and bound every stale layer for a disable has finished this case.
