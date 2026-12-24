# File Sync: Review and Practice

Read the [Progressive Design Mainline](01-file-sync-progressive-design-mainline.md), close it, and work for 45–60 minutes.

1. Identify the pressure or failure.
2. Explain why the current design fails.
3. Choose the smallest change that addresses it.
4. State the guarantee and its cost.
5. Name a measurement or test that could disprove the guarantee.

## 1. A 45-minute interview walkthrough

| Minute | What to do | Key points to say |
|---|---|---|
| 0–5 | Clarify | Sync across devices with offline edits; file-level conflict unit; files to 100 GB; sharing and revocation; out: co-editing, E2EE |
| 5–10 | Estimates | 100M DAU, 23k commits/s avg (70k peak), ~2 PB/day uploads, ~100M concurrent connections, metadata ~360B rows ≈ 36 TB before indexes and logs |
| 10–15 | API and model | Namespace, file_id, rev, block list, journal, cursor; `CommitFile` with `base_rev`; `NEED_BLOCKS` |
| 15–20 | Minimal design and why it breaks | Whole-file upload + polling; four failures |
| 20–27 | Content path | Chunk + hash, signed URLs direct to object store, commit after blocks, resumable, dedup scope |
| 27–33 | Sync path | Journal per namespace in the same transaction, cursor, long-poll hint, outbox event |
| 33–38 | Conflicts | CAS on base_rev, conflict copy, delete vs edit, stable file IDs |
| 38–42 | Scale | Shard by namespace, hot shared folders, read replicas for ListChanges |
| 42–45 | Security and lifecycle | ACL fail-closed, revocation and 15-minute URL tail, trash, conservative GC, async malware scan |

## 2. Follow-up questions with model answers

**Q: Two offline devices edit the same file. What happens?**
The first to reconnect commits rev N+1. The second's commit carries `base_rev = N`, gets `CONFLICT`, saves its version as a conflicted copy, and downloads N+1. Both versions exist; the user decides. No timestamps are compared.

**Q: Why not last-writer-wins?**
It silently discards an accepted edit, which violates the primary invariant, and device clocks are unreliable for ordering.

**Q: Payment-style exactly-once for commits?**
Commits are idempotent: a retry with the same (namespace, path, base_rev, content hash) returns the original `new_rev` instead of `CONFLICT`. That makes timeouts safe.

**Q: How does a device that was offline for a month catch up?**
It pages `ListChanges` from its cursor. If the cursor is past journal retention, the server returns `CURSOR_RESET` with the current journal position; the device lists the namespace, reads `ListChanges` from that position to catch changes made during the listing, and reconciles by file_id and rev, creating conflict copies for any local edits whose base no longer matches.

**Q: An attacker knows the SHA-256 of a file someone else uploaded. Can they get it?**
Not if the commit's block-existence check is scoped to the caller's namespace (or to blocks they just uploaded). An unscoped check would turn a hash into a capability: commit the hash list, then download.

**Q: Isn't long-poll just polling with extra steps?**
Re-arming 100M connections every ~60 s is ~1.7M requests/s, but they are answered in memory by notification servers (latest journal ID per namespace) and never touch the metadata DB; polling `ListChanges` would hit the DB shards at ~3.3M/s for mostly empty results.

**Q: Why separate metadata and block storage?**
Different scale (bytes/s vs ops/s by orders of magnitude), different consistency (metadata needs transactions and CAS; blocks are immutable and content-addressed), and different cost profile.

**Q: How does dedup interact with privacy?**
Cross-user dedup can reveal that a file exists elsewhere. Keep dedup per user or per namespace, or make the client always upload (server dedups silently behind the scenes).

**Q: Revoke access to a shared folder — what can still leak?**
Blocks for which the user already holds a signed URL, until it expires (≤ 15 min), and anything already synced to their devices. New metadata and new URLs are denied within 60 s.

**Q: Why long-poll instead of pushing changes over WebSocket?**
Either transport works. The key choice is that the notification carries only "namespace advanced" and the client pulls via cursor, so notification loss or duplication never causes divergence and no permission data travels on the push channel.

**Q: A shared folder has 50,000 members.**
Writes serialize on one shard (fine at hundreds/s); the read stampede after each commit is smoothed by jittered wake-ups, a cached latest journal page and read replicas.

**Q: How do you delete blocks safely?**
Pin each block generation before commit and hold the pins until the references are durable. Use mark-and-sweep with a multi-day grace period to find candidates. Delete only if an atomic check confirms that the block is still unpinned and its generation has not changed since marking. Never sweep on the user delete path. Alert on any read of a swept block.

## 3. Common mistakes

- Storing file bytes in the metadata database or proxying uploads through API servers.
- Committing metadata without verifying and pinning every block.
- Ordering changes by wall-clock timestamps instead of a per-namespace journal ID.
- Silently picking a winner on conflict.
- Sharding by file ID, which breaks per-namespace ordering and makes shared folders cross-shard.
- Treating notification as the source of truth.
- Forgetting that signed URLs cannot be revoked.
- Garbage-collecting blocks synchronously on delete.

## 4. Variations

| Variation | What changes |
|---|---|
| Photo backup only (append-mostly, rare edits) | Conflicts nearly vanish; focus on upload throughput, thumbnails and dedup |
| Collaborative documents (Google Docs-style) | Operation-level sync with OT/CRDT and a per-document sequencer; files become documents |
| Enterprise with legal hold | Deletes become soft forever for held namespaces; GC must consult holds |
| End-to-end encrypted | Server-side dedup and scanning disappear; keys per folder; sharing becomes key distribution |
| LAN sync | Devices exchange blocks peer-to-peer; the server still orders metadata |

## 5. Self-check questions

1. What does `OK(new_rev)` guarantee about blocks and metadata?
2. Why must the journal append be in the same transaction as the file row update?
3. What is the shard key, and what operation becomes non-atomic because of it?
4. Describe a delete-versus-edit conflict and its outcome.
5. Why is fixed-size chunking bad for inserts?
6. Compute concurrent connections and notification nodes.
7. What is the revocation boundary in minutes, and why?
8. When does a device get `CURSOR_RESET`, and what does it do?
9. What makes block GC safe?
10. Name two validation metrics you would watch.

Passing standard: derive the architecture from whole-file sync, defend conflict handling without timestamps, and state the revocation and GC boundaries precisely.
