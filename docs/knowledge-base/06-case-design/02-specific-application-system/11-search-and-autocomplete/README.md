# Designing search and autocomplete

## Case portrait

| Dimensions | Focus |
|---|---|
| Primary Archetype | Distributed Search / Ranking |
| Core invariants | Identify the index version used for each result. Propagate deletions and permission revocations to every query path within the stated deadline. |
| Quality attribute priority | Relevance → Latency → Availability → Index Freshness |
| Traffic / Data Shape | Read-heavy, CPU-heavy Query, Query Fan-out, Document Asynchronous Ingestion, and Highly Skewed Popular Query |
| Failure strategy | When individual Shard times out, results marked as Partial can be returned; index update failure can be replayed; when permissions cannot be confirmed, Fail-closed |
| Security Boundary | Private Document Authorization, Delete Propagation, Query Log Privacy, Crawl Abuse and Malicious Documents |
| Key Patterns | Inverted Index, Index Sharding, Scatter-Gather, Ranking, Query Cache, CDC / Event Ingestion |

## Functional boundaries

- Search authorized documents, supporting keyword query, filtering, sorting, paging and Autocomplete.
- The basic version focuses on on-site search; Web Crawler, advertising, personalized recommendations and complex semantic search will be expanded later.

## Service targets and sizing assumptions

- Peak 100,000 Query/s; ordinary keyword query P99 < 300 ms, Autocomplete P99 < 50 ms.
- Compare index versions on the same queries and human relevance labels. Reject a version if either metric below drops beyond the agreed threshold.
  - **Recall@K** measures coverage: relevant documents in the first K results divided by all known relevant documents for that query. Returning 3 of 5 in the first 10 gives Recall@10 = 60%.
  - **Normalized discounted cumulative gain (NDCG)@10** measures order: give highly relevant documents more credit, discount lower positions, then divide the top-ten score by the best possible score for those labels. Moving the best match from tenth to first can raise NDCG without changing recall.
- Ordinary document updates will be searchable within 5 minutes; deletions and permission revocation will disappear from the Search, Cache and Suggest paths within 60 seconds.
- A single Shard timeout can return results with `partial=true`; Partial private results must not be returned when permission filtering fails.

What is designed here is a complete search application. For reusable Prefix → Top-K components, see also [General Basic System: Search Autocomplete](../../01-common-basic-system/08-search-autocomplete/README.md).

## End-to-end request flow

1. Capture document changes, including deletions and permission updates, from the authoritative source.
2. Parse each document into searchable fields, access metadata and a source version.
3. Update the sharded inverted index and publish a queryable version.
4. Parse each query and fan out to the relevant shards within a deadline.
5. Filter by permissions, merge shard candidates and rank the results. Mark incomplete results as partial. Do not return private data when authorization is uncertain.
6. Serve autocomplete from a separate prefix index. Apply the same deletion and permission rules so suggestions cannot reveal hidden documents.

## Core topics

- Data boundaries for Document, Field, Term, Posting List and Index Version.
- Index Sharding, Replica, Query Routing, Scatter-Gather and Top-K Merge.
- Ranking Feature, Result Stability, Pagination and Tail Latency.
- Full Index Build, Incremental Update, Backfill, Traffic Cutover and Rollback.
- Index Freshness, Delete Propagation, Permission Filtering and Source of Truth Reconciliation.
- Query Cache, Popular Query, Autocomplete Prefix Index, Spelling Correction and Abuse Prevention.

## Essential data and ownership

| Data | Roles | Typical Storage |
|---|---|---|
| Source Document | Authoritative business facts | Original business database or Object Storage |
| Index Document | Standardized index input | Event Stream / Staging Storage |
| Inverted Index | Derived Data serving keyword retrieval | Search Index Storage |
| Suggest Index | Derived Data serving Autocomplete | Memory / Search Index |
| Index Manifest | Records Shard, Replica and Index Version | Metadata Store |
| Query Log | Quality Assessment, Capacity and Popular Query Analysis | Event Stream / Analytical Store |

## Key trade-offs

- Higher Index Freshness increases the cost of ongoing writes, Merge, and Cache Invalidation.
- Wider Query Fan-out improves Recall and also amplifies Tail Latency and CPU.
- Precomputing more Ranking Features can reduce query latency, but increase storage and update complexity.
- Partial Result improves Availability, but the API must let the caller know that the result is incomplete.

## Interview questions

- How to make newly deleted private documents disappear from Search Result and Autocomplete as soon as possible?
- An Index Shard times out, should it return a Partial Result, the old result, or fail overall?
- How to verify the old and new indexes and perform Read Cutover safely during Full Reindex?

## Design exercises in order

1. API, data model and minimum index for on-site search;
2. Index Sharding, Query Fan-out, Top-K Merge and Ranking;
3. Incremental Indexing, Freshness, Deletion and Permissions;
4. Autocomplete, spelling correction and popular Query Cache;
5. Reindex, Shadow Query, Cutover, Recovery and Cost.
