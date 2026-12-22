# Design a File Sync System

This case trains how to start from "upload a whole file to a server, poll for changes" and let file size, bandwidth, multi-device offline edits, notification fan-out and sharing revocation force the next mechanisms: chunked content-addressed storage, a metadata service with a per-namespace change log and cursors, optimistic concurrency with explicit conflict copies, a notification channel, and short-lived signed URLs. It does not rebuild any specific cloud drive product.

The default learning path has three documents:

1. This article: case portrait, scope, external semantics, architecture map and completion conditions.
2. [Progressive Design Mainline](01-file-sync-progressive-design-mainline.md): from whole-file upload to a multi-device sync service.
3. [Review and Practice](02-file-sync-review-and-practice.md): 45-minute walkthrough, follow-ups, mistakes, variations and self-checks.

Client-side sync engine details and chunking/deduplication depth are in [`optional/`](optional/); real-time collaborative editing, end-to-end encryption and multi-region active-active stay in the [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#2-functional-scope); [Service targets](#3-non-functional-assumptions) |
| Estimation | [Metadata writes and bandwidth](01-file-sync-progressive-design-mainline.md#2-estimates-that-change-decisions) |
| API and Data Model | [Commit and sync API](#4-external-semantics); [Change journal](01-file-sync-progressive-design-mainline.md#6-pressure-devices-need-to-know-what-changed) |
| High-Level Architecture | [Metadata and block paths](#6-target-architecture-map) |
| Deep Dive | [Block negotiation](01-file-sync-progressive-design-mainline.md#4-pressure-large-files-and-unreliable-networks); [Conflicting edits](01-file-sync-progressive-design-mainline.md#8-pressure-concurrent-offline-edits) |
| Trade-offs and Extensions | [Sync trade-offs](01-file-sync-progressive-design-mainline.md#12-trade-offs-and-where-to-stop); [Variations](02-file-sync-review-and-practice.md#4-variations) |

## 1. Case portrait

| Dimension | Focus |
|---|---|
| Primary archetype | Multi-device State Sync (Specific Application System) |
| Core invariants | An accepted file version is never silently overwritten or lost; every device converges to the server's namespace state; sharing and deletion have explicit propagation semantics |
| Quality-attribute priority | Durability → Conflict correctness → Privacy → Sync latency → Cost |
| Traffic / data shape | Large objects split into chunks, small incremental metadata changes, many devices per user, intermittent connectivity, read/write ratio near 1 for content but metadata reads ≫ writes |
| Failure strategy | Offline edits are kept as explicit versions; conflicts produce a conflict copy, never a silent overwrite; fail-closed when permission metadata is uncertain |
| Security boundaries | Private files, shared folders and links, revocation, malicious files, cross-tenant isolation, chunk dedup must not leak existence across users |
| Key patterns | Content Addressing, Chunking, Change Log, Cursor, Optimistic Concurrency, Version History, Long-poll notification, Signed URL |

## 2. Functional scope

Core functions:

- Upload and download files up to 100 GB with chunked, resumable transfer.
- Sync a folder tree across a user's devices (desktop, mobile, web), including offline edits.
- Version history (restore a previous version within 30 days) and trash for deletes.
- Share folders with other users (read or edit) and create share links; revoke both.

Out of scope:

- Real-time co-editing inside a document (operational transform / CRDT).
- Block-level merge of concurrent binary edits.
- End-to-end encryption where the server cannot read content.
- Full-text search, previews/thumbnails pipeline, enterprise compliance holds and eDiscovery.
- Multi-region active-active writes for one namespace.

## 3. Non-functional assumptions

| Item | Assumption |
|---|---|
| Users | 500M registered, 100M daily active, average 2.5 devices each |
| Data | ~10 GB stored per daily active user, little for the other 400M registered users → ~1 EB logical total (100M × 10 GB) |
| Files | ~3,000 files per user on average; median file well under 1 MB, mean ~3 MB because of the long tail to 100 GB (3,000 × 3 MB ≈ 10 GB) |
| Write rate | Each DAU changes ~20 files/day → 2B file commits/day ≈ 23,000 commits/s average, ~70,000/s peak |
| Content upload | ~20 MB new data per DAU/day after dedup → ~2 PB/day ≈ 23 GB/s average |
| Durability | Committed file versions: RPO ≈ 0, 11 nines object durability |
| Freshness | 99% of online devices see metadata changes within 10 s; content transfer is bandwidth-bound |
| Revocation | New metadata and new signed URLs blocked within 60 s of revocation; signed URLs live ≤ 15 minutes and are scoped to one object |
| Availability | 99.99% for metadata reads and commits; download availability follows object storage |

## 4. External semantics

```text
CommitFile(namespace, path, base_rev, block_hashes[], size) → OK(new_rev) | CONFLICT(current_rev) | NEED_BLOCKS(missing[])
ListChanges(namespace, cursor)                              → changes[], new_cursor, has_more
LongPoll(namespaces + cursors)                               → "changes available" | timeout
```

- `OK(new_rev)`: the new version is durable in metadata and all its blocks are durable in block storage. Other devices will see it through the change log.
- `CONFLICT`: someone committed after `base_rev`; nothing was overwritten. The client saves its version as a conflict copy.
- `NEED_BLOCKS`: upload those chunks first, then retry the commit. Commit is idempotent per (namespace, path, base_rev, content hash): a retry after a lost `OK` returns the same `new_rev`, not `CONFLICT`.
- A cursor is an opaque position in a namespace's change log; replaying from any valid cursor yields the same final state.

## 5. Core invariants

1. A file version is committed only after all its blocks are durably stored; metadata never references a missing block.
2. A commit succeeds only if its `base_rev` equals the current revision (compare-and-set); otherwise no overwrite happens.
3. Every committed change gets a monotonically increasing journal ID within its namespace; devices apply changes in journal order.
4. Blocks referenced by any live version or trash entry are never garbage-collected.
5. Permission checks happen on every metadata read and every signed-URL issuance; when the permission store cannot answer, access is denied.
6. Dedup across users never reveals whether another user owns a given content hash, and knowing a hash never grants access to its content: a commit may reference a block only if it exists in the caller's dedup scope or the caller has just uploaded it.

## 6. Target architecture map

```mermaid
flowchart LR
    C[Client sync engine] -->|metadata API| API[API / Metadata Service]
    C -->|chunk upload / download via signed URL| BS[(Block Storage: object store, content-addressed)]
    C -->|long poll| N[Notification Service]
    API --> MD[(Metadata DB: sharded by namespace)]
    API --> J[(Per-namespace journal)]
    API --> ACL[(Sharing / ACL)]
    J --> Bus[Change events]
    Bus --> N
    Bus --> Scan[Malware scan / other consumers]
    GC[Block GC] --> MD
    GC --> BS
```

Pressure chain:

```text
Upload whole file, poll server listing
→ 100 GB files and flaky networks
→ Chunking, resumable upload, direct-to-object-store
→ Duplicate content and small edits
→ Content-addressed blocks, upload only missing blocks
→ Devices need "what changed since X"
→ Per-namespace journal + cursor
→ Polling 250M devices is too expensive and too slow
→ Long-poll notification on namespace
→ Concurrent offline edits
→ base_rev compare-and-set, conflict copy
→ Scale of metadata
→ Shard by namespace, hot shared folders
→ Sharing, revocation, deleted files
→ ACL checks, short signed URLs, trash and version GC
```

## 7. Core topics and links

- Object storage and large objects: [Large Object and Object Storage](../../../03-data-and-storage/06-large-object-and-object-storage/README.md).
- Optimistic concurrency: [Optimistic Lock, Pessimistic Lock and Lease](../../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md).
- Cursor and ordering: [Stable Ordering and Cursor Pagination](../../../02-core-concepts/10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md), [Event Ordering and Logical Clock](../../../02-core-concepts/10-time-ordering-and-unique-id/02-event-ordering-and-logical-clock.md).
- Sharding and hot namespaces: [Hotspot and Cross-Shard Operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md).
- Change events: [Reliable Event Publishing Path](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md).
- Idempotent commits: [Idempotent API and External Side Effect](../../../02-core-concepts/06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md).

## 8. Completion standards

Without the documents, you can:

- Derive the architecture from whole-file upload, naming the pressure behind each component.
- Explain why metadata and content are separated and why the commit happens after block upload.
- Explain how a device catches up after a week offline, and how it knows to start.
- Walk through two offline devices editing the same file and what each user sees.
- Size metadata, block storage and notification connections, and say which number drove a decision.
- Explain revocation within 60 s when signed URLs already exist.
- Explain why block GC is dangerous and how it stays safe.

## 9. Directory

```text
README.md
01-file-sync-progressive-design-mainline.md
02-file-sync-review-and-practice.md
optional/
  optional-chunking-dedup-and-block-gc.md
  optional-client-sync-engine.md
PARKING-LOT.md
REVIEW.md
```
