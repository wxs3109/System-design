# Read Scaling and Derived Read Models

A catalog can handle checkout writes but struggle to serve searches. Would another copy of the same tables help, or does the query need a different representation? Try an index, a smaller projection or a better query plan before adding another store.

## Choosing a read path

| Pressure | Starting point | Why it helps |
|---|---|---|
| Too many reads of the same shape | Read replica | Spreads queries across copies |
| Full-text or geographic search | Specialized index | Supports different lookup operations |
| Expensive repeated joins or aggregates | Materialized view | Moves work out of the request path |
| Commands and queries need different models | Separate write and read models | Lets each evolve around its access patterns |

The [authoritative database](../../03-data-and-storage/05-source-of-truth-and-derived-view/README.md) owns business facts. Replicas and projections may lag. A query service chooses a path, enforces tenant and access rules, and limits fallback traffic. It never edits a projection to correct an authoritative fact.

## Scaling reads with replicas

```mermaid
flowchart TD
  W[Write service] -->|commit| P[Primary]
  P -->|replicate changes| R[Read replica]
  Q[Query service] -->|ordinary read| R
  Q -->|fresh read| P
```

A successful write meets the primary's commit contract. With asynchronous replication, a replica can be healthy and still lack that write. For [read-your-writes consistency](../../02-core-concepts/03-cap-and-consistency-model/03-consistency-model-and-session-guarantee.md#read-your-writes), return a version or replication position with the write. Read from a replica known to have applied it, wait within the request deadline, or use a sufficiently current primary read.

Routing a user to the primary for a fixed interval reduces surprises but does not prove that replicas have caught up when the interval ends. If the product allows lag, say how long a new item may be absent.

## Building a query-specific view

```mermaid
flowchart TD
  W[Write service] -->|commit| P[Primary]
  P -->|committed changes| B[Projector]
  B -->|versioned updates| V[Read model]
  Q[Query service] -->|search or lookup| V
```

A projector builds a search index **from the authoritative item catalog**. Similarly, posts and follow relationships produce feed entries, orders produce monthly lists per customer, and transaction details produce report totals.

Store source IDs, source versions, stable sort keys and only the fields the query needs. Every extra copy makes edits, deletions and access changes more expensive to propagate.

Command Query Responsibility Segregation (CQRS) separates command and query models. They can share a database. Neither event sourcing nor independent services are prerequisites. Split storage when scaling, isolation or ownership justifies the additional failure modes.

## Freshness and fallback policies

| Request | Preferred path | If the view is behind |
|---|---|---|
| Search or browse | Index or replica | Serve allowed stale results or reduce features |
| Read after editing | Copy at or beyond the write position | Wait briefly or read the primary |
| Verify access or deletion | Current authoritative check | Withhold the item if the check fails |
| Audit | Authoritative records or audit log | Report unavailability rather than inventing facts |

Cap fallback concurrency and requests per second. A failing replica pool must not send more traffic to the primary than it can handle. A full-text query may have no affordable equivalent on the primary.

## Diagnosing stale or incorrect results

- **Replica unavailable or behind:** compare applied positions and route only eligible reads elsewhere.
- **Projector stalled:** alert on commit-to-visibility delay and suspend features that depend on fresh data.
- **Missing change:** compare expected IDs and values against the source. Zero consumer lag cannot detect a change skipped by faulty code.
- **Duplicate or out-of-order delivery:** apply changes idempotently. For full replacements, reject older versions. For deltas, detect gaps and replay missing inputs.
- **Incompatible schema:** isolate the affected records, fix the reader and replay. Track omissions even if the pipeline resumes.

## Rebuilding and validating a view

1. Create an empty version and capture a consistent source snapshot with a matching change position. Retain changes throughout the rebuild.
2. Backfill the snapshot, then apply subsequent changes, including deletions and permission changes. If the two overlap, prevent older copies from overwriting newer versions.
3. Compare coverage, versions, permission checks and representative query results at a common position.
4. Start a canary rollout. Compare latency and correctness before expanding traffic.
5. Keep the previous view current during the rollback window. Retire it only after the window closes.

See [reliable event publishing](../03-reliable-event-publishing-path/README.md) and [schema compatibility](../../03-data-and-storage/09-schema-evolution-and-data-life-cycle/README.md) for the change pipeline.

## Capacity and interview checklist

Estimate primary write load, replica read load, storage and update amplification, and p95/p99 time from commit to query visibility. Check the hottest tenant and partition. Reserve capacity for bounded fallback and measure rebuild time under normal traffic.

- [ ] Which query justifies the extra copy? Would an index suffice?
- [ ] Which reads can tolerate lag, and which require a current authorization decision?
- [ ] What happens if every replica fails at once?
- [ ] Can the team reconstruct the view without trusting its existing contents?
- [ ] What comparison detects wrong results even when replication is current?
