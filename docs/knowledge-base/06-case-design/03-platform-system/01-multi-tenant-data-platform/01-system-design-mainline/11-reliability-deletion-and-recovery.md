# Reliability, deletion and recovery

## Authoritative state and derived views

| State | Recovery source | What to verify |
|---|---|---|
| Tenant, Workspace, Item and access metadata | Replicated database or backup | Ownership, permissions and current version pointers |
| Definition versions | Definition store replica or backup | Every referenced version is readable. |
| Files, tables and snapshots | Data replicas and backups | Every published manifest references complete data. |
| Secrets | Protected recovery copy or rotation | No revoked grant becomes valid again. |
| Operations and Attempts | Durable run records and commit receipts | Resolve unknown outcomes before retrying. |
| Capacity usage | Usage ledger and retained usage events | Reconcile late and duplicate samples. |
| Search, lineage and cache | Authoritative state and retained events | Missing search results do not imply deletion. |

## Three write paths

### Save an Item

Persist an immutable definition. In one metadata transaction, conditionally advance the current version and write its outbox entry. If the transaction fails, clean up the unreferenced version later. Never point metadata at missing content.

### Submit an Operation

Save the Operation snapshot, submission key and outbox event together. After dependencies and admission checks pass, persist the dispatch decision and its outbox entry. The relay retries failed publication. A duplicate delivery must not create a second logical run or a second valid lease.

### Commit job output

Stage and validate the output. The data plane checks the active fencing token when atomically publishing a snapshot. The scheduler records success only after confirming the commit. If the reply is lost, reconcile by Operation ID before deciding whether to retry.

## What failures look like

| Failure | User impact | Recovery |
|---|---|---|
| API crash | Ambiguous response | Retry with the same idempotency key. |
| Metadata primary failover | Edits pause | Promote a synchronized replica. Serve only reads that meet consistency and authorization requirements. |
| Event bus delay | Stale search or lineage | Read by ID while consumers catch up. |
| Worker crash | Slower run | Reconcile committed output and fence expired Attempts before reassignment. |
| Old worker resumes | Late write attempt | Reject its stale token at commit. |
| Workload outage | Affected jobs wait or fail | Bound retries and isolate pools so other engines can continue. |
| Capacity manager unavailable | New work cannot be admitted | Queue within deadlines. Respect existing reservation limits. |
| Shared storage failure | A query or job cannot read or write | Retry within limits or fail over to a valid replica. Never report false success. |

During a control plane outage a worker may continue only while its lease, credentials and reservation remain valid. Losing the ability to verify authority is not permission to renew indefinitely.

## Deletion, restoration and purge

```mermaid
flowchart TB
  ACTIVE --> DELETING --> SOFT_DELETED
  SOFT_DELETED -->|authorized restore| ACTIVE
  SOFT_DELETED -->|retention expires| PURGED
```

1. Record the requester, time and idempotency key. The asset catalog marks the Item `DELETING` and publishes `ItemDeleting` through its outbox.
2. Block new runs. Stop schedules, resolve in-flight commits and fence remaining writers.
3. Hide the Item from ordinary listings. Retain its definition and owned data during the recovery window. Invalidate derived views and caches.
4. An authorized restore must win a conditional transition before purge begins. Recheck permissions and dependencies and publish `ItemRestored`.
5. After retention expires, claim cleanup exclusively. Delete only unshared content, release references and retry incomplete cleanup. Mark `PURGED` and publish `ItemDeleted` after cleanup completes. Preserve required audit and usage records.

Treat Workspace or Tenant deletion as a resumable batch with per-resource progress, not one large transaction.

## Recovery objectives by store

Use the [regional recovery targets](01-scenarios-and-requirements.md#service-objectives-and-failure-boundaries) separately for metadata and definitions. A restored catalog may be newer than the restored definitions. Withhold incomplete resources until their dependencies are recovered. Price replication for business data by recovery tier, reconcile active runs first and rebuild derived views later.

## Recovery signals

- **Control plane:** Item API success, p99 latency and metadata replication lag.
- **Scheduling:** oldest queued age, completion rate, retries, CU usage, debt and admission decisions.
- **Data plane:** read, write and commit failures and orphaned staging bytes.
- **Isolation:** denied cross-tenant requests, policy propagation delay and grant failures.
- **Recovery:** outbox backlog, index lag and restore drill results.

Correlate restricted traces by tenant, Workspace, Item, Operation and Workload IDs where available. Do not log secrets or raw customer data.
