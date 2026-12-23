# Sources of truth and derived views

When a database, cache, timeline and search index disagree, **which copy resolves the conflict?** Define who can change each fact and how to recover every copy.

## Data roles and recovery

| Data role | Purpose | How it changes | Recovery | Example |
|---|---|---|---|---|
| Source of truth | Own the business fact | Only through the owning service | Restore protected data | Post, order status |
| Derived view | Optimize a query | Recompute from facts | Snapshot and replay | Author timeline |
| Search index | Retrieve ranked matches | Index committed changes | Reindex source records | Post search |
| Read cache | Reduce latency | Refresh from a source | Discard and refill | Feed first page |

Durability and authority are independent. A persistent timeline can still be a derived view. Do not edit the post independently in a derived view, search index or read cache.

## When to build a derived view

A frequent query may require a costly join, aggregation, reversed relationship lookup or specialized search. First measure whether a normal index in the source database meets the target. If not, compare faster reads with additional writes, storage, stale results and repair work. An asynchronous view is appropriate only if the freshness contract allows lag or a fallback handles it.

## Derived view contract

| Decision | Question |
|---|---|
| Authority | Which records resolve conflicting versions? |
| Query | Which read does the view accelerate? |
| Key | How are results grouped, ordered and paginated? |
| Contents | Does the view store IDs, display fields or both? |
| Freshness | How long can updates lag? Must authors see their own writes? |
| Access | When must deletions and revocations take effect? |
| Rebuild | Which snapshot, version and change stream are required? |
| Verification | How are missing, duplicate, stale or misordered entries detected? |

A new recommendation may appear seconds late. That does not imply a revoked user may keep reading it. Enforce the access policy when assembling the response, even while physical cleanup is pending.

## Feed entry fields

```text
FeedItem(viewer_id, rank_time, post_id, author_id, source_version)
```

Group by viewer and sort by `(rank_time, post_id)` for a chronological view. Use `source_version` to detect older post updates. Fetching text from the authoritative post adds a lookup but avoids keeping many text copies synchronized. Copying titles and author names saves reads at the cost of propagating edits, deletions and permission changes. A ranking score cannot override post visibility or follow status.

## Case: News Feed

In [News Feed](../../06-case-design/02-specific-application-system/03-news-feed/):

| Data | Role | Reason |
|---|---|---|
| `Post`, `Follow` | Source of Truth | Determine whether the post exists and whether the user follows the author |
| Author Timeline | Derived View | Quickly read Post ID by author and time |
| Following / Followers | Forward and reverse indexes | Find followed authors for reads and followers for write fan-out |
| FeedItem | Derived View | Calculate the home page candidates for ordinary users in advance |
| Feed Cache | Cache | Serve the first page faster |

A missing timeline entry does not prove that the original post was deleted. Rebuild the timeline from posts, relationships and the relevant ranking inputs. Conversely, a stale entry for a deleted post must not make it visible.

## Case: Multi-tenant data platform

In the [multi-tenant platform](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/04-what-exactly-is-stored-in-item.md), use the catalog to resolve item identity and the authoritative definition version. Search results, lineage graphs and rankings are derived views.

Include `tenant_id` and the relevant source version in each derived entry. Filter by tenant and enforce current permissions. A search match alone does not establish access.

## Derived-view monitoring

- Measure commit-to-query delay, not just time to consume an event.
- Compare sampled source records with expected entries and versions. Count missing, duplicate, stale and misordered results.
- Track rebuild progress, failed partitions and estimated completion time.
- Measure deletion and revocation propagation independently of ordinary update lag.
- Check fallback traffic, success rate and load on the authoritative service.

A consumer can have zero broker lag while silently skipping records. Reconcile business results, not just message offsets.

## Related topics

- [Reliable delivery and idempotent consumption](../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md)
- [Distributed caches](../../04-Infrastructure-Components/04-distributed-cache/README.md)
- [Reliable event publishing](../../05-general-design-patterns/03-reliable-event-publishing-path/README.md) and [derived read models](../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md)

## Derived view checklist

- [ ] Label each copy with its authority and purpose.
- [ ] Identify the query each view serves.
- [ ] Set separate deadlines for freshness and access revocation.
- [ ] Define deletion, permission and schema version handling.
- [ ] Identify the source version and replay point for recovery.
- [ ] Reconcile actual results against source records.
