# Fan-out and Aggregation

Fan-out sends one input to many targets. Aggregation combines results from several sources. A notification broadcast needs distribution but not necessarily aggregation. A federated search does both.

An index that supports “who follows me?” and “whom do I follow?” is not itself fan-out. Fan-out starts when the system uses those relationships to distribute a post or query several authors.

## Deciding where to do the work

Start with an indexed query or a few bounded parallel calls. Add distribution jobs when a write cannot wait for every recipient, or materialize a view when the slowest read branch dominates [tail latency](../../02-core-concepts/02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md). Consider the largest audience and busiest tenant, not just the average.

### Fan-out on write

```mermaid
flowchart TD
  P[Post and distribution intent] -->|start job| J[Enumerate recipients]
  R[Follow relationships] -->|target set| J
  J -->|bounded batches| Q[Queue]
  Q --> W[Workers]
  W -->|insert reference| A[Feed A]
  W -->|insert reference| B[Feed B]
  W -->|insert reference| C[Feed C]
```

Commit the post and a recoverable distribution intent together. A job enumerates recipients and sends bounded batches to workers. Each worker writes a reference into each recipient's view. Reads are cheap, but each post multiplies writes and takes time to reach everyone. This works best with frequent reads and reasonably bounded audiences.

### Fan-out on read

```mermaid
sequenceDiagram
  participant R as Reader
  participant G as Aggregator
  participant A as Source A
  participant B as Source B
  R->>G: Request page
  par Query A
    G->>A: Fetch candidates
    A-->>G: Sorted items
  and Query B
    G->>B: Fetch candidates
    B-->>G: Sorted items
  end
  G-->>R: Ranked page
```

The aggregator selects relevant sources, reads them in parallel, then merges the candidates. Writes are cheap and relationship changes can be reflected at query time. The price is more reads, aggregation CPU and exposure to slow branches. Bound the number of sources and the time spent waiting.

### Hybrid distribution

For a [news feed](../../06-case-design/02-specific-application-system/03-news-feed/README.md), merge the reader's precomputed feed with recent posts fetched from a small set of high-reach authors. Deduplicate and rank the combined candidates before returning a page.

Classify authors by distribution cost, freshness target and read budget, not a universal follower count. During a switch, define a version or time boundary for each path. Overlap safely, deduplicate by post ID and remove old entries only after verifying coverage.

## Components and state ownership

| Component | Responsibilities | Not responsible for |
|---|---|---|
| Authoritative post store | Own original posts and versions | Proving every feed is current |
| Relationship store | Identify eligible targets or sources | Storing the post body |
| Distribution job | Track scope, cursor and batch status | Creating original posts |
| Dispatcher and [queue](../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md) | Schedule bounded batches and retries | Guaranteeing unique business effects |
| Worker | Apply idempotent updates | Deciding whether the original post exists |
| Recipient view | Serve reconstructible items | Owning authoritative facts |
| Aggregator | Limit concurrency, filter, merge and paginate | Maintaining original objects |

Messages can carry just the object ID, version and target range. A small rendering snapshot saves a lookup, but creates extra copies that must be updated or deleted. A reference costs another read but reduces that maintenance burden.

## Completion and partial results

Distinguish the post commit, acceptance of the distribution job and visibility in a recipient's feed. A creation API can confirm the first two without waiting for the third. A separate objective might require 99.9% of eligible recipients to see the post within 30 seconds. Measure actual coverage, not merely queue acceptance.

A billing summary might require every source. Recommendations may permit a partial result if a minimum number of sources respond by the deadline. Mark incomplete results and define whether late branches can contribute to a later page.

## Batching and capacity limits

Persist a stable target snapshot or enumeration cursor and split the work into bounded batches. Retry a failed batch instead of restarting a distribution to millions of recipients. Limit batch size and concurrency per object, tenant and worker pool so one popular post cannot monopolize capacity.

$$
\text{Derived writes per second} \approx \text{Posts per second} \times \text{Mean recipients per post}
$$

$$
\text{Source reads per second} \approx \text{Queries per second} \times \text{Mean sources per query}
$$

These estimates exclude retries and extra pages. Check p95, p99 and maximum audience size too. A single enormous audience can miss its freshness target even when average throughput fits.

## Stable sorting and pagination

Ask each source for the same order, such as descending `(event_time, item_id)`. The ID breaks ties. Filter unauthorized items, deduplicate by business ID, then select the page.

Preserve the last emitted sort boundary. If sources progress independently, keep their continuation positions and any unconsumed candidates, or use a server-side snapshot. An offset alone can skip or repeat items after inserts, timeouts or retries. See [primary keys and schemas](../../03-data-and-storage/02-data-model-primary-key-and-schema/README.md) and [index and query paths](../../03-data-and-storage/04-index-and-query-path/README.md).

## Recovering missing or duplicate items

| Failure | Observable symptom | Recovery |
|---|---|---|
| Duplicate batch | Repeated feed entries | Upsert by recipient and object; reject stale versions |
| Worker crash | Only some recipients updated | Replay the batch idempotently |
| Persistent target error | Job never finishes | Isolate failed targets and retry after repair |
| Backlog growth | Feeds become stale | Throttle, prioritize and add capacity where parallelism permits |
| Relationship change | Former followers still see entries | Apply the stated relationship and access rules at read time |
| Source timeout | Incomplete or slow page | Enforce branch deadlines and the partial-result policy |
| Corrupted view | Missing or extra items | Rebuild from authoritative objects and relationship history |

Define whether an unfollow affects only future posts or also removes historical entries. Deletion and permission revocation may require immediate access checks as well as asynchronous cleanup. Future distribution alone cannot remove an old copy.

### Proving coverage after a rebuild

For a fixed target set, count each recipient once as completed, failed or pending. Those counts must sum to the intended target count. Compare actual IDs and versions against the expected set as well: totals alone can hide substitutions.

Track oldest pending age, recipients completed per minute and progress for hot objects. Rebuild a separate view for an object, recipient or time range. Validate it before switching reads. If the inputs cannot reproduce the view, protect it as an independent data asset.

## Example applications and interview questions

Chat and notifications distribute events to inboxes or devices. Search merges ranked candidates from partitions. Configuration rollouts distribute changes in batches and track coverage. Avoid this machinery when one indexed query or local transaction meets the requirement.

1. Which facts, relationships and derived copies does the system own?
2. Should a popular author incur extra writes or extra reads? What sets the threshold?
3. What is guaranteed at API response time and what remains pending?
4. Can a partial result be returned without corrupting pagination?
5. How can a repair prove that no recipients were omitted or counted twice?
