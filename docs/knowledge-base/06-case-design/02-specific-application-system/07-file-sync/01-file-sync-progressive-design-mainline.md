# File Sync: Progressive Design Mainline

## 1. Requirements and scope

Clarify first:

- **Sync, not just storage.** The hard part is keeping N devices converged while each can be offline, not storing bytes.
- **Unit of conflict.** The file. Two concurrent edits to one file produce two versions; the system does not merge binary content.
- **Namespace.** A user's root folder is one namespace; a shared folder is its own namespace mounted into each member's tree. This choice is what later makes sharing and sharding tractable.
- **What does "saved" mean?** The client shows "synced" only after the server commits the version.

## 2. Estimates that change decisions

| Quantity | Calculation | Result | Decision it forces |
|---|---|---|---|
| Commits | 100M DAU × 20 changes/day | 2B/day ≈ 23k/s avg, ~70k/s peak | Metadata must shard; a single relational primary tops out well below this with indexes and journal writes |
| Metadata rows | 100M DAU × 3,000 files, plus 2B commits/day × 30 days of versions | 300B file rows + 60B version rows ≈ 360B rows; at ~100 B/row ≈ 36 TB, before inactive users, indexes and logs | Shard by namespace across a few hundred DB shards. The commit peak decides this more than bytes: ~70k/s ÷ ~300 commits/s per shard ≈ 230 shards |
| Content ingress | 100M × 20 MB/day | ~2 PB/day ≈ 23 GB/s | Clients must upload directly to object storage; API servers must not proxy bytes |
| Stored content | ~1 EB logical; dedup and compression maybe 20–30% savings | ~0.7–0.8 EB physical before replication/erasure coding | Object storage with erasure coding, tiering of cold blocks |
| Online devices | 100M DAU × 2.5 devices, ~40% online at peak | ~100M concurrent long-poll connections | Notification is its own fleet; at ~100k connections per node ≈ 1,000 nodes |
| Polling alternative | 100M devices polling every 30 s | ~3.3M requests/s, almost all empty | Polling is rejected: costs far more and gives 15 s average latency |

The single most decision-changing number is content bytes vs metadata ops: they differ by many orders of magnitude, so they get separate paths.

## 3. Minimal design: whole-file upload and polling

```mermaid
flowchart LR
    C1[Device A] -->|"PUT whole file"| S[App server]
    C2[Device B] -->|GET /list every 30 s| S
    S --> DB[(Files table)]
    S --> FS[(Disk / object store)]
```

It works for a few users with small files. It breaks on:

- A 10 GB upload over Wi-Fi fails at 9 GB and restarts from zero.
- Editing one paragraph in a 50 MB file re-uploads 50 MB.
- Device B learns of changes only by listing the whole tree.
- Two devices write the same path; the last write wins silently.

Each break is one pressure below.

## 4. Pressure: large files and unreliable networks

### Mechanism: chunking, direct upload, commit after blocks

Split files into blocks (fixed 4 MB in the basic version). Each block is identified by its SHA-256 hash. A **manifest** lists these hashes in file order, including repeated blocks. Negotiate with metadata first: send the manifest, upload only missing blocks, then retry the same commit. Until it succeeds, other devices still read the previous version.

```mermaid
sequenceDiagram
    participant C as Client
    participant M as Metadata Service
    participant B as Block Storage
    C->>C: split file, hash blocks
    C->>M: CommitFile(path, base_rev, [h1..hn])
    M-->>C: NEED_BLOCKS([h2, h7]) + signed upload URLs
    C->>B: PUT h2, PUT h7 (parallel, resumable)
    B-->>C: stored (verifies hash)
    C->>M: CommitFile(path, base_rev, [h1..hn]) again
    M->>B: verify and pin all block generations
    B-->>M: pinned
    M->>M: CAS on base_rev, persist version references and append journal
    M->>B: release pins after durable commit
    M-->>C: OK(new_rev)
```

- Content bypasses the API fleet (signed URLs to object storage), so 23 GB/s of ingress scales with the object store, not with app servers.
- A failed transfer retries only the missing blocks; a 100 GB file is 25,600 blocks, each retried independently.
- **Invariant 1**: the commit verifies and pins each block against garbage collection until the version references are durable. Orphan blocks after an abandoned upload are possible and harmless (GC later); a version pointing at a missing block is impossible.
- Block storage verifies the hash on write so a client cannot store bytes under someone else's hash.
- The existence check is scoped: a block counts as present only if it is in the caller's dedup scope (its namespace) or was uploaded by this commit's signed URLs. Otherwise anyone who learned a hash (for example from a leaked block list) could commit it into their own namespace and then download the content.

### Cost and boundary

Two round trips per commit and a "check blocks" step. A file is visible to others only after the full commit, never half-uploaded.

## 5. Pressure: re-uploading unchanged content

Content addressing already gives:

- **Within a file**: an edit that changes block 3 of 12 uploads one block.
- **Across versions**: a new version shares unchanged blocks with the old one; version history is cheap.
- **Across files of one user**: copies and moves upload nothing.

Fixed-size blocks fail for insertions: inserting one byte at the start shifts every block boundary. **Content-defined chunking** (rolling hash boundaries) fixes this at the cost of variable block sizes; see [Chunking, Dedup and Block GC](optional/optional-chunking-dedup-and-block-gc.md).

**Cross-user dedup** saves storage but creates a privacy side channel: if uploading a hash returns "already have it" instantly, a user can probe whether anyone has a specific file. The basic version dedups only within a user (or within a namespace); cross-user dedup, if used, must still require the full upload or a proof of possession, so the client cannot observe it (invariant 6).

## 6. Pressure: devices need to know what changed

### Why listing fails

Listing 3,000 files every 30 s from 100M devices is ~10B row reads per second. And a list does not tell you about deletes or moves cheaply.

### Mechanism: per-namespace journal and cursor

Every commit, delete, move or permission change in a namespace appends one entry with a monotonically increasing `journal_id` (invariant 3), **in the same transaction** as the file-table update. That transaction is local because the namespace lives on one shard ([section 9](01-file-sync-progressive-design-mainline.md#9-pressure-metadata-scale-and-hot-namespaces)).

```text
journal(namespace_id, journal_id, path, op, file_id, rev, block_list_hash, timestamp)
```

A device stores a cursor = (namespace_id, last journal_id applied). `ListChanges(cursor)` returns the next entries in order. A device that was offline for a week pages through its backlog. If its cursor is older than the journal retention (say 90 days, journal compacted), the server returns `CURSOR_RESET` together with the current `journal_id` J, read **before** the listing starts. The device does a full listing, reconciles it against its local state, and then calls `ListChanges` from J. A listing takes many pages, so files can change while it runs; the entries after J contain every such change. Some of them are already in the listing, and applying them again is harmless. A cursor taken after the listing could miss changes.

Why this is right: the journal is the single ordered source; the file table is a derived "current state" view. See [Stable Ordering and Cursor Pagination](../../../02-core-concepts/10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md).

## 7. Pressure: freshness without polling

### Mechanism: long-poll notification on namespaces

1. Device opens `LongPoll({ns1: cursor1, ns2: cursor2})` to a notification server, held up to ~60 s.
2. After a commit, the metadata service publishes `namespace X advanced to journal_id J` to a change-event bus (outbox from the same transaction so no event is lost; see [Reliable Event Publishing Path](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md)).
3. Notification servers subscribed to X tell every waiting device "changes available"; the device then calls `ListChanges` itself.

The notification carries no data and no permission-sensitive content, so losing or duplicating one is harmless: the cursor tracks progress. Recheck on long-poll timeout and periodically call `ListChanges` from the saved cursor with jitter, even if no notification arrives. This slower check also covers a stale notification server. That makes notification a best-effort, horizontally scalable layer (~1,000 nodes for 100M connections). Long-poll is not free: re-arming 100M connections every ~60 s is ~1.7M requests/s. The difference from polling is that these are answered in memory by notification servers comparing cursors with the latest journal ID per namespace, not by metadata DB reads; holding requests longer or using WebSockets cuts the re-arm rate further. WebSockets work equally well; long-poll is simpler through proxies and mobile networks. Mobile apps in the background rely on push notifications from the OS and sync on wake.

Freshness: commit → event bus → notification → `ListChanges` ≈ 1–3 s typical, within the 10 s P99 target.

## 8. Pressure: concurrent offline edits

### Scenario

Laptop and phone both have `report.docx` at rev 7. Both edit offline. The laptop reconnects first and commits rev 8. The phone then commits with `base_rev = 7`.

### Mechanism: compare-and-set on base_rev, conflict copy

- Commit succeeds only if `current_rev == base_rev` (invariant 2). The phone gets `CONFLICT(current = 8)`.
- The phone keeps its edit as `report (Phone's conflicted copy 2026-12-13).docx`, commits that as a new file, and downloads rev 8 for the original path.
- Both versions are now explicit; the user merges by hand. Nothing was lost; nothing was silently chosen.

```mermaid
sequenceDiagram
    participant L as Laptop
    participant M as Metadata
    participant P as Phone
    L->>M: Commit(report, base=7)
    M-->>L: OK(rev 8)
    P->>M: Commit(report, base=7)
    M-->>P: CONFLICT(current=8)
    P->>M: Commit("report (conflicted copy)", base=none)
    M-->>P: OK
    P->>M: ListChanges → rev 8 of report
```

Alternatives:

| Option | Cost |
|---|---|
| Last-writer-wins by timestamp | Silent loss; clocks skew; violates the core invariant |
| Pessimistic file lock (check-out) | Impossible offline; locks leak when devices die |
| Automatic merge | Only for formats with merge semantics (text, CRDT docs); out of scope |

Delete versus edit conflict: if one device deletes and another edits offline, the edit wins (the file is restored with the new version) because losing data is worse than resurrecting a file. Folder rename versus file add: operations reference stable `file_id`s, not paths, so an add into a renamed folder lands in the renamed folder.

See [Optimistic Lock, Pessimistic Lock and Lease](../../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md) and the client side in [Client Sync Engine](optional/optional-client-sync-engine.md).

## 9. Pressure: metadata scale and hot namespaces

### Mechanism: shard metadata by namespace

- All rows of one namespace (files, versions, journal) live on one shard. Commit + journal append is a single-shard transaction; ordering is per shard, which is all devices need.
- ~360B file and version rows (~36 TB) across a few hundred shards (for example a sharded MySQL fleet or a distributed SQL store). A lookup service maps namespace → shard.
- A cross-namespace move (from personal folder into a shared folder) is a copy into the target namespace plus a delete in the source, with an idempotency key so a retry does not duplicate; it is not atomic, and a temporary duplicate is acceptable, but never delete the source before the target commit is durable.

### Hot namespaces

A company-wide shared folder with 50,000 members creates two hot spots:

- **Write**: commits to one namespace serialize on one shard. A few hundred commits/s is the realistic ceiling; above that, split the folder into sub-namespaces (an admin action) rather than complicate ordering.
- **Read fan-out**: one commit wakes 50,000 devices that all call `ListChanges` at once. Mitigate with jittered wake-ups, a cache of the latest journal page per namespace, and read replicas for `ListChanges` (stale by at most a few hundred ms, which the cursor tolerates).

See [Hotspot and Cross-Shard Operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md).

## 10. Pressure: sharing, revocation and deletion

### Sharing

A shared folder is a namespace with an ACL (members and roles). Every metadata call checks the caller's membership; downloads require a signed URL issued only after the same check (invariant 5). When the ACL store is unavailable, the service denies rather than serves (fail-closed).

### Revocation within 60 s

- Removing a member updates the ACL and appends a journal entry; the member's devices are told to unmount the namespace. Their next metadata call is denied once the ACL change is visible to the checking server: immediately if the ACL is read from the primary, within the TTL if from a cache (TTL ≤ 60 s, or invalidated on change), which is where the 60 s bound comes from.
- Already-issued signed URLs cannot be recalled; they are scoped to one block and expire in ≤ 15 minutes. That gap is the declared boundary: a revoked user can finish downloading blocks they already hold URLs for, but cannot list or obtain new ones. Shorter URL lifetime trades issuance load for a tighter window.
- Revocation does not delete copies already synced to the user's device; no system can.

### Deletion, trash and version history

- Delete is a journal entry and a tombstone; the file stays in trash for 30 days, versions for 30 days.
- **Block GC** deletes a block only when no live version, trash entry or in-progress upload references it (invariant 4). Because references live on hundreds of shards, GC uses mark-and-sweep with a grace period (for example a block must be unreferenced for 7 days) to reduce false positives. An atomic check against active pins and generation changes prevents a racing commit from losing its blocks. Deleting a referenced block is unrecoverable, so GC is deliberately slow and conservative. Details in [Chunking, Dedup and Block GC](optional/optional-chunking-dedup-and-block-gc.md).

### Malicious files

Change events also feed an asynchronous malware scanner. Flagged files have share links disabled and downloads by others blocked; the owner is notified. Scanning is asynchronous so it never blocks sync.

## 11. Critical failures

| Failure | Visible result | Recovery |
|---|---|---|
| Upload interrupted | Progress resumes from the last stored block | Client retries missing blocks |
| Commit timeout after server committed | Client retries; idempotent commit returns the same `new_rev` | Idempotency key = (namespace, path, base_rev, content hash), recorded in the commit transaction and kept at least as long as clients retry |
| Metadata shard primary fails | Commits for those namespaces fail for seconds to a minute; clients queue locally | Failover to a synchronous replica (RPO ≈ 0) |
| Notification server dies | Devices reconnect; changes are not lost because cursors are the truth | Reconnect with jitter |
| Event bus lag | Sync slows; correctness unaffected | Long-poll timeout falls back to `ListChanges` |
| ACL store unavailable | Shared namespace access denied | Fail-closed by design |
| Client bug corrupts local state | Device re-syncs from server via full listing, then `ListChanges` from the position noted before the listing | `CURSOR_RESET` path |

## 12. Trade-offs and where to stop

| Decision | Chosen | Rejected |
|---|---|---|
| Conflict model | File-level CAS + conflict copy | LWW (silent loss), locks (fail offline), auto-merge (format-specific) |
| Change discovery | Journal + cursor + long-poll hint | Full listing, polling, pushing data over notification |
| Sharding | By namespace | By file or user (breaks shared-folder ordering) |
| Content path | Direct to object storage via signed URL | Proxy through API (bandwidth bottleneck) |
| Dedup scope | Per user / namespace | Cross-user without proof of possession (existence leak) |

Stop here when a single region converges devices within 10 s, never loses a committed version, and revocation has a stated 15-minute signed-URL tail. Co-editing, end-to-end encryption, LAN sync and multi-region writes are in the [Parking Lot](PARKING-LOT.md).

Validation signals: commit conflict rate, time from commit to other-device apply (P99), orphan block ratio, GC deletions vs referenced-check failures (must be zero), `CURSOR_RESET` rate, revocation-to-deny latency.
