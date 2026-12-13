# Optional: trie, top-K and index layout

Read after the [main line](../01-search-autocomplete-the-main-line-of-progressive-design.md).

## 1. Building top-K bottom-up

After inserting all candidates with scores, compute each node's top-$K$ by merging children's lists and the node's own terminal candidate, bottom-up in one pass: $O(N \cdot K \log K)$ for $N$ nodes. Store references (candidate IDs) rather than strings.

## 2. Memory layout

- Pointer-based tries waste memory (8-byte pointers, per-node objects). Production indexes use compact arrays: nodes serialized in DFS order, children as sorted byte ranges, candidate IDs as varints.
- Radix (compressed) tries merge single-child chains, cutting node count several times.
- FSTs share both prefixes and suffixes; Lucene's suggesters use them and load from immutable files via memory mapping.
- Memory-mapped snapshot files make "load new version" a file swap and let the OS page cache share memory.

## 3. Hash map variant

For each candidate, emit `(prefix, candidate, score)` for every prefix up to length $L$; group by prefix; keep top-$K$. For 100 M candidates of average length 25 and $L = 20$ this is up to 2 B prefix rows before grouping; after grouping the number of distinct prefixes is smaller but still large. It serves well from a key-value store and shards by prefix hash; short prefixes remain hot and need caching.

## 4. Region and locale

Either one index per (locale, region) for large regions, or one per locale with region scores stored per candidate and region-specific top-$K$ only for the first few prefix levels. Pick by memory.
