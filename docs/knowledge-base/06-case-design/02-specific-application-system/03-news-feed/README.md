# News Feed: from a single database to a recoverable service

## Case portrait

| Dimensions | Focus |
|---|---|
| Primary Archetype | Social Fan-out / Derived Timeline |
| Core invariants | Post and Follow are authoritative. Rebuild FeedItems from these records. Enforce current eligibility and the removal deadline on every read path. |
| Quality attribute priority | Scalability → Availability → Freshness, while maintaining permission boundaries |
| Traffic and data shape | Read-heavy traffic, a skewed follow graph, expensive fan-out and hot keys |
| Failure strategy | The chronological feed can lag within its freshness budget; fact writes must be persisted and confirmed |
| Security Boundaries | Private Accounts, Blocks, Removal Propagation, Media Access and Abuse Prevention |
| Key Patterns | Outbox, Fan-out on Write / Read, Derived Read Model, Sharding, Replay, Reconciliation |

Versions 01–08 scale the same chronological feed. Version 09 adds media and interactions, including likes, replies and reposts.

[Read first 01–08 Evolution Contract](00-0108-evolution-contract.md)

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Following Feed contract](00-0108-evolution-contract.md#fixed-function); [Service targets](08-resumable-production-version-news-feed/02-capacity-estimation-and-slo.md#slos-and-consistency-goals) |
| Estimation | [Feed reads](08-resumable-production-version-news-feed/02-capacity-estimation-and-slo.md#users-and-read-traffic); [Fan-out writes](08-resumable-production-version-news-feed/02-capacity-estimation-and-slo.md#posting-and-writing-to-feeditem) |
| API and Data Model | [API](01-basic-news-feed/05-interfaces-and-exceptions.md); [Post and Follow](01-basic-news-feed/02-data-model-and-table-structure.md); [Cursor paging](01-basic-news-feed/04-home-page-reading-and-paging.md#use-cursor-to-query-the-next-page) |
| High-Level Architecture | [Write and read paths](08-resumable-production-version-news-feed/03-list-of-roles-components-and-data.md#10-core-process-list); [Feed assembly](05-fan-out-on-write-news-feed/04-home-page-reading-and-attention-semantics.md#reading-steps) |
| Deep Dive | [Hybrid merge](06-hybrid-distribution-news-feed/03-mixed-reading-and-paging.md); [Shard keys](07-sharding-extension-news-feed/02-how-to-fragment-various-types-of-data.md#shard-table) |
| Trade-offs and Extensions | [Push versus pull](05-fan-out-on-write-news-feed/01-why-pre-generate-feeds.md#read-and-write-trade-offs); [Ranking](#if-the-product-later-requires-ranking) |

## How the nine versions build on each other

| Level | Primary goal | New core capabilities | Still unresolved |
|---|---|---|---|
| [01 Basic Edition](01-basic-news-feed/README.md) | Minimal functional run-through | Single database, SQL, keyset cursor | Single point of failure, read pressure |
| [02 Data durability](02-data-reliable-version-news-feed/README.md) | Fact data will not be lost due to single node failure | Synchronous standby, WAL, backup, PITR, RPO/RTO | Feed read pressure |
| [03 Read scaling](03-read-the-extended-version-news-feed/README.md) | Isolate and extend read traffic | Read Replica, Redis, Database Fallback Protection | Cache Miss still does JOIN |
| [04 Asynchronous Index Version](04-asynchronous-index-version-news-feed/README.md) | Establish reliable asynchronous data pipeline | Outbox, Events, Timeline, Following/Followers, Shadow Validation | JOIN while still reading online |
| [05 Fan-out on Write version](05-fan-out-on-write-news-feed/README.md) | Avoid repeated joins | FeedItem, Fan-out Job/Queue, follow_id, Canary Cutover | Write amplification for popular authors |
| [06 Hybrid Fan-out version](06-hybrid-distribution-news-feed/README.md) | Bound distribution work for popular authors | WRITE/READ, Mode History, two-way Merge | Single cluster capacity and hotspots |
| [07 Sharding](07-sharding-extension-news-feed/README.md) | Capacity, throughput and fault domain | virtual bucket, Shard Router, online migration | Silent Missing Writes, system recovery |
| [08 Recoverable Production Version](08-resumable-production-version-news-feed/README.md) | Detection, mitigation, repair and disaster recovery | Persistent version, Reconciliation, Replay, Observability, Cross-region recovery | New product features |
| [09 Rich Media and Interactive Version](09-rich-media-and-interactive-version-news-feed/README.md) | Expand product capabilities | Like, pictures, videos, Reply, Repost, Quote, Bookmark, Poll | Recommendation, search, DM, live broadcast |

## Fixed features and first occurrences

| Features | 01–08 | 09 |
|---|---|---|
| Plain text post/delete | Yes | Retained |
| Follow/Unfollow | Yes | Retained |
| Reverse chronological order Following Feed | Yes | Retained |
| Like | None | Introduced here |
| Pictures/Videos | None | Introduced here |
| Reply/Repost/Quote/Bookmark/Poll | None | Introduced here |

## Data migration by version

| Level | Fact data changes | New derived data | Migration methods |
|---|---|---|---|
| 01 | User, Post, current Follow | None | Create the table and use it |
| 02 | Table structure unchanged | None | Create Standby from snapshot; catch up to target WAL position |
| 03 | Table structure unchanged | Redis performance copy | Read Replica Shadow Read; Cache-aside lazy loading |
| 04 | Post/Follow same transaction adds Outbox | Timeline, Following, Followers | Snapshot location + Historical Backfill + Consumption to target Outbox offset + Shadow Diff |
| 05 | Store follow intervals with `follow_id` | FeedItems and fan-out jobs | Seed active intervals, backfill candidates and run a read canary |
| 06 | Persist distribution mode and version on each post | Mode history and live timeline reads | Default existing posts to WRITE; enable READ for selected authors |
| 07 | The factual logical model remains unchanged | Shard placement, Shard Map | bucket snapshot + CDC + Shadow Read + epoch switching |
| 08 | The factual logical model remains unchanged | Persistent version, Reconciliation status, audit and recovery data | Audit first and then repair; acceptance after disaster recovery drill |
| 09 | Interactions, PostMedia and MediaAsset | Counters, conversation indexes and notifications | Start with no historical interactions. Old posts have no media references. |

## Failure modes by version

| Version | Risk | Control |
|---|---|---|
| 01 | A disk failure loses acknowledged writes | [Add replication and backups](02-data-reliable-version-news-feed/README.md) |
| 02 | An accidental deletion propagates to all replicas | Immutable backups and point-in-time recovery |
| 03 | A replica or cache serves stale state | Lag-aware routing, read-your-writes and visibility checks |
| 04 | A commit never produces an event or a backfill skips a partition | Transactional outbox, coverage checks and shadow comparisons |
| 05 | A batch or recipient is missing | Scan unfinished jobs and compare results against the join |
| 06 | A missing timeline entry hides a READ post | Compare the timeline with authoritative posts |
| 07 | Migration misses updates or creates two writers | Change capture, fencing and routing epochs |
| 08 | Silent gaps, stale caches or a regional outage | Version checks, reconciliation, replay and recovery drills |
| 09 | Media objects and interaction counts diverge from metadata | Idempotent workers and reconciliation against authoritative records |

## Upgrade threshold example

These illustrative thresholds are not product measurements. Validate the actual limits against load tests and the operating budget.

| From | Example threshold | Reason to upgrade |
|---|---|---|
| 01 → 02 | A single machine failure must not lose acknowledged posts | Protect durability before scaling reads |
| 02 → 03 | Primary continuous CPU > 60%–70%, feed reading accounts for the majority of I/O, and write P99 is dragged down by slow queries | Offload reads while keeping a bounded fallback path |
| 03 → 04 | cache miss Feed P99 > 500 ms; readers who follow many authors scan too many candidates; Redis failure can consume all Read Replica capacity | Access directions need to be organized in advance |
| 04 → 05 | P99 event lag below 10 seconds, shadow mismatch below 0.01% and a successful rebuild drill | Start a limited read cutover and monitor missed posts |
| 05 → 06 | A single post is expected to have a fan-out of more than one million, or a few authors contribute > 20% of the queue workload | Change to READ for extreme authors |
| 06 → 07 | The capacity or throughput utilization of any Store continues to exceed the 60%–70% safety threshold, or the hot key cannot be mitigated by caching/copying | Sharding by stable access key is required |
| 07 → 08 | The system has multiple fault domains, but Silent Missing Writes, DLQ recovery and regional RPO/RTO cannot be quantified | Establishing a closed loop for production recovery |

## Fact loss, missing candidates and stale visibility

| Type | Example | Whether business facts are missing |
|---|---|---|
| Fact loss | Confirmed Post disappears after Primary failure | Yes, must be prevented by replication and backup of 02 |
| Derived-data Missing Write | Post exists, but one FeedItem or Timeline is missing | No, but it will temporarily miss the post and requires Replay/Reconciliation |
| Stale visibility | A replica or cache still returns a deleted post or a post from an ended follow interval | No. Check current visibility and reject stale versions |

## If the product later requires ranking

Use the merged timelines as a candidate pool, not the final order. Filter ineligible posts, score a bounded set, then return the top results. Freeze that order for the paging session or changing scores can move posts across pages. Fall back to chronological order if scoring times out. This changes the product contract; see [Recommendation System](../15-recommendation-system/README.md).

## Reading method

For each step, identify the pressure, the smallest useful change, the migration plan and the new failure mode. Use the [migration review checklist](news-feed-evolution-audit-report.md#migration-review-checklist) to test your answer.

[Return to case design directory](../README.md)
