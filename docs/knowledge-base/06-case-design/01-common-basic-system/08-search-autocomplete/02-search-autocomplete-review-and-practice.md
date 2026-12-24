# Search Autocomplete: review and practice

Read the [Progressive design](01-search-autocomplete-the-main-line-of-progressive-design.md) first, then practice closed-book.

## 1. A 45-minute interview walkthrough

| Minute | What to do | What to say |
|---|---|---|
| 0–5 | Clarify | Prefix completion from popular queries; top 10; locale/region; trends 5 min; removals 60 s; latency target |
| 5–10 | Estimate | 1 M QPS peak; ~2.5 GB of raw strings per large locale; measure the compressed index and confirm that two snapshots fit in memory; server count from QPS; build takes hours → need streaming path |
| 10–13 | API | `GET /suggest?q&locale&region&limit`; normalization shared with build; empty is valid |
| 13–20 | Data structure | Why `LIKE` fails; trie with top-K per node; hash-map alternative |
| 20–28 | Build pipeline | Logs → aggregate with decay and threshold → build → validate → snapshot → pointer flip |
| 28–34 | Scale and hot prefixes | Client debounce and cache, edge cache, replicate whole locale |
| 34–40 | Trends and removals | Streaming windows + overlay merge; blocklist filter + purge |
| 40–45 | Failures and wrap-up | Bad build rollback, degrade to empty, metrics, trade-offs |

## 2. Follow-ups with model answers

**How does a sudden trend appear within minutes?** Streaming windowed counts with a heavy-hitters sketch, ratio to baseline, small overlay published every minute, merged at query time; edge TTL bounds the remaining delay.

**Why not update the trie in place?** A count change updates top-K lists along the whole path under concurrent reads; immutable snapshots are simpler, cache-friendly and roll back in one step.

**How do you handle the hot prefix `"a"`?** Mostly edge and client cache hits; servers replicate the whole locale so there is no single shard for `"a"`.

**How do you remove an offensive suggestion?** Blocklist published to all servers in seconds, applied after merge on every response, CDN purge of all its prefixes, excluded from the next build, verified by a prober.

**How do you personalize?** Re-rank the 20 candidates stored per prefix, not just the 10 returned, with user features in a separate step (a larger set needs a larger stored K and more memory); personal responses are not edge-cacheable; keep the generic path as fallback.

**How do you prevent manipulation?** Count distinct clients, bot filtering, rate limits on log events, thresholds, human review for trend spikes on sensitive topics.

**What if the index does not fit in one machine?** Shard by prefix range within a locale with an even split by traffic, keep short prefixes replicated everywhere.

**Typos?** Optional fuzzy layer (edit distance 1 on prefixes longer than ~4 characters) merged with lower score.

## 3. Common mistakes

- Searching the subtree at query time.
- Sharding by first letter.
- Putting user IDs into the index or serving rare queries (privacy leak).
- Forgetting caches when promising removal times.
- Building a real-time mutable trie for "freshness" without a reason.
- Returning errors instead of an empty list under overload.
- Different normalization at build and query time.

## 4. Variations

| Variation | What changes |
|---|---|
| E-commerce catalog | Candidates from product titles and categories; inventory filter; facets in suggestions |
| Contact / people picker | Per-user corpus, permission filtering; no edge cache |
| Address autocomplete | Geographic ranking, huge static corpus, fuzzy tokens |
| Code completion | Context-aware, model-based; different problem |
| Multi-language (CJK) | Segmentation and input-method composition; prefixes are not keystrokes |

## 5. Self-check

1. Size the index and compute server count.
2. Why does storing top-20 but returning top-10 matter?
3. Draw the build pipeline and name the validation checks.
4. What does the version in the response buy you?
5. Explain the 5-minute trend budget step by step.
6. Explain the 60 s removal budget step by step.
7. Which failures produce empty suggestions, and why is that correct?
