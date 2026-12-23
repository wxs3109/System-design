# Designing a recommendation system

## Case positioning

Design the whole recommendation service, not just its ranking model. Trace one request through serving and feedback:

> Retrieve candidates and features, rank eligible items, then serve the results. Record feedback against the original experiment assignment.

The serving path must combine candidates and features of different ages within a strict deadline. Define a safe fallback, explain the ranking and preserve the evidence needed to evaluate it.

## Case portrait

| Dimensions | Focus |
|---|---|
| Primary Archetype | Personalized Retrieval and Multi-stage Ranking |
| Core invariants | Serve only authorized items. Keep experiment assignment stable and traceable. Tie each impression, click and conversion to the correct request without counting duplicates. |
| Design Drivers | Relevance, P99 Latency, Freshness, Availability, Experiment Integrity, Cost |
| Traffic / Data Shape | High read traffic, parallel candidate retrieval, online feature lookups, frequent behavioral events, offline and real-time pipelines |
| Failure strategy | Drop slow candidate sources before the deadline. Fall back to non-personalized results when needed, but omit any item whose eligibility is unknown. |
| Security Boundary | Consent, PII, access to user profiles, content security, artificial engagement and ranking manipulation, experimental data isolation |

## Scenario and scope

### Scope

- Retrieve candidates from multiple sources for each user and context. Set a budget for each source, then merge and deduplicate the results.
- Obtain online/near-line features, perform rough and fine sorting, and return results within deadline.
- Perform qualification, permissions, content security, frequency control and business policy filtering before final response.
- Record Request, Experiment Assignment, Exposure, Click, Conversion and other events to support training, evaluation and experiment attribution.
- Supports versioned release, canary, rollback and fallback of models, features, rules and experiments.

### Out of scope

- No specific deep learning algorithm is derived, nor is the offline training platform completely redone.
- Not responsible for content production, social graph or search indexing itself; they are candidate sources or relied upon.
- Ad bidding, budget consumption and billing accuracy are not incorporated into this case.

## A minimal request and feedback loop

Suppose `GET /recommendations?limit=10` has a 100 ms deadline. Assign the user to a stable experiment group before serving and record the assignment with a request ID.

1. **Retrieve (30 ms).** Fetch up to 50 items from followed authors and 50 trending items in parallel. Merge by item ID. If one source times out, use the other.
2. **Fetch features (20 ms).** Batch-read item age and the user's recent topic counts. These inputs are *features*. Ignore stale counts or skip personalization when consent is absent.
3. **Rank (20 ms).** Prefer items in recently viewed topics, breaking ties by recency. If ranking fails, use the trending list in its existing order.
4. **Serve (30 ms).** Check current visibility and policy even on fallback. Return up to ten eligible items; omit items whose eligibility is unknown. Log the ordered IDs, rule version and fallback reason.
5. **Learn asynchronously.** Log an exposure only when an item is shown. Join clicks to exposures by request and item ID, deduplicate by event ID, and update topic counts for later requests where consent allows. Compare clicks per exposure between groups alongside latency and fallback rate. A returned but unseen item is not a negative example.

## Recommendation Pipeline: Six Design Decisions

### 1. Candidate Generation

- Which sources contribute items: similar content, collaborative filtering, followed accounts, trends or rules?
- Set recall, latency, freshness, cost and candidate-count targets for each source. What happens if one source times out, returns duplicates or crowds out the others?

### 2. Feature Retrieval

- Who owns user, item, context and interaction features? How do training and serving share definitions and versions without leaking future information into training?
- Which missing or stale features have safe defaults? Which missing policy fields require excluding an item?

### 3. Ranking

- How much time and compute can each ranking stage use? How do you trade relevance against diversity, exploration and repetition limits?
- Which model, feature and rule versions must you retain to reproduce a decision?

### 4. Serving

- How do you propagate the request deadline, cancel overdue work and select a fallback when a dependency fails?
- Which candidates, embeddings, features or final results can you cache? How do permissions and personalization affect the cache key?

### 5. Feedback Loop

- Which IDs connect requests, candidate positions, impressions, clicks and conversions? How do late, duplicated or missing events affect labels?
- How do you measure position and selection bias instead of reinforcing only the most popular items?

### 6. Experimentation

- Should assignment be stable per user, session or request? How will retries, multiple devices and caches affect group membership?
- Distinguish assignment from actual exposure. Compare group sizes, latency and fallback rates before attributing a change in engagement to the model.
- Which guardrail metrics and thresholds trigger rollback? How do you account for novelty effects and delayed conversions? How do you keep mutually exclusive experiments from enrolling the same user?

## Measurements and acceptance criteria

- Break down the end-to-end P95/P99 Latency Budget and define the minimum quality of results that can still be returned after a timeout.
- Simultaneously measure online Relevance, Coverage, Diversity, Freshness, user long-term value and system cost, and cannot just give a single CTR.
- Define freshness / staleness upper bounds for candidates, features, models and behavioral events respectively.
- Account for peak size of recommendation requests, online feature reads, and behavioral ingestion, as well as major CPU/GPU, storage, and network costs.
- Verify policy filtering is not bypassed by Cache, Fallback, or legacy signatures; verify privacy removal and Consent change propagation.
- Exercise candidate source timeout, Feature Store partial failure, model service overload, event backlog, incorrect model release, and experiment contamination.
- Monitor the number of candidates, time spent at each stage, Fallback Rate, feature missing/outdated rate, model version, policy filtering rate, event completeness, experimental Sample Ratio and unit request cost.

## Differences from adjacent cases

| Adjacent Cases | Main Question of the Case | Differences in Recommendation |
|---|---|---|
| [News Feed](../03-news-feed/) | Content production, following relationships, Fan-out and Timeline derivation | Recommend recall from multiple sources and optimize personalized sorting, without requiring content to come from following relationships |
| [Search / Autocomplete](../11-search-and-autocomplete/) | Retrieve and rank results for an explicit query | Recommendations usually lack an explicit query and rely more on user profiles, exploration and feedback loops |
| [Ads / Clickstream Analytics](../13-ads-clickstream-analytics/) | Event-time aggregation, reporting and billing verification of behavioral events | Recommendation consumes behavior signals to improve online decisions. It prioritizes low-latency serving and experimentation rather than billing accuracy. |

## Prerequisites and dependency contracts

It is recommended to complete [News Feed](../03-news-feed/), [Search / Autocomplete](../11-search-and-autocomplete/), [Ads / Clickstream Analytics](../13-ads-clickstream-analytics/) and [Message Queue / Event Stream](../../01-common-basic-system/11-message-queue-event-stream/). When expanding, you must write down the freshness, deadline, failure, version, and responsibility boundaries of Feature Store, Model Serving, Event Stream, Cache, and policy services respectively.

## Review questions

- Will more real-time features definitely improve results; what online dependencies and costs does it add?
- How does the system ensure deadline, minimum result volume and diversity after a candidate source times out?
- Why is recording a click not enough to form a reliable training label?
- If the experiment is bucketed correctly, but the Exposure Event is lost, how will it contaminate the conclusion?
- Why must permission, policy and privacy filtering still apply during fallback?
