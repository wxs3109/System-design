# Optional: trends, removal and personalization

Read after the [main line](../01-search-autocomplete-the-main-line-of-progressive-design.md).

## 1. Trend detection

For query $q$: short-window rate $r_s$ (5 min), baseline $r_b$ (decayed 7-day). Trending if $r_s / (r_b + \epsilon) > \theta$ and distinct clients in the window ≥ threshold. Score boost decays as the window cools, so the overlay drops it automatically. Count-Min Sketch overestimates counts; pair it with a top-N heap and verify candidates with exact counts in the stream job state.

## 2. Abuse

- Discard events from clients exceeding a per-client query rate.
- Count distinct clients (by daily pseudonym), not events.
- Hold sensitive categories (names of people plus negative words) for human review before they can trend.

## 3. Removal semantics

| Type | Example | Match |
|---|---|---|
| Exact | A specific defamatory phrase | Normalized equality |
| Pattern | Slurs inside any suggestion | Token match |
| Scoped | Legal removal in one country | Locale/region scope |

Scoped removals mean the blocklist is evaluated with request context.

## 4. Personalization

Two-stage: the generic top 20 stored per prefix in the index, then re-rank with user signals (recent searches on device, coarse location). Keep the user's own history client-side where possible. Personal results bypass edge cache; latency budget must include the feature lookup, so cap it (for example 10 ms) and fall back to generic ranking on timeout.
