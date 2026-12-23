# Optional: Chunking, Dedup and Block GC

Review [resumable uploads](../01-file-sync-progressive-design-mainline.md#4-pressure-large-files-and-unreliable-networks), [block reuse](../01-file-sync-progressive-design-mainline.md#5-pressure-re-uploading-unchanged-content), [deletion](../01-file-sync-progressive-design-mainline.md#10-pressure-sharing-revocation-and-deletion) before this exercise.

## 1. Fixed-size versus content-defined chunking

**Fixed-size** (4 MB): block i covers bytes [4i MB, 4(i+1) MB). Cheap and simple. An in-place edit changes one block; an insertion or deletion shifts every later boundary, so every later block hash changes.

**Content-defined chunking (CDC)**: slide a rolling hash (for example Rabin fingerprint or Gear hash used by FastCDC) over the bytes and cut a boundary when the low bits of the hash match a pattern. Boundaries depend on local content, so an insertion only changes the block(s) around it. Set min/avg/max sizes (for example 1/4/16 MB) to avoid tiny or huge blocks.

| Criterion | Fixed | CDC |
|---|---|---|
| CPU | Hash only | Rolling hash + hash |
| Insert in middle | Re-upload rest of file | Re-upload ~1–2 blocks |
| Block count predictability | Exact | Statistical |

Compressed or encrypted formats (zip, many media files) change globally on small edits; no chunking helps there.

## 2. Block storage

- Block key = SHA-256 of content (optionally scoped: hash(namespace_salt || content) to restrict dedup to a namespace).
- Blocks are immutable; storage verifies the hash on upload.
- Small blocks are often packed into larger objects for object-store efficiency, with an index (block → object, offset); this adds a compaction job.
- Erasure coding (for example 10+4) instead of 3× replication cuts raw overhead from 3.0× to 1.4×.

## 3. Reference tracking

Options:

- **Reference counts** per block, updated on every commit and version expiry. Fast to decide, but counts must be updated across shards and any bug corrupts them permanently.
- **Mark-and-sweep**: periodically scan all live versions, trash entries and pending uploads across all shards; a block unmarked for a full grace period is a deletion candidate, not yet safe to delete. Slow but self-correcting.

Common practice: both. Refcounts flag candidates; mark-and-sweep confirms before deletion.

## 4. The GC race

1. Sweep starts and finds block X unreferenced.
2. A client calls `CommitFile` referencing X (it existed, so no upload was requested).
3. Sweep deletes X. The new version now points at a missing block: invariant broken.

Defenses:

- Coordinate pins and deletion in the block store. Pin the exact generation before committing a reference. Before releasing the pin, make the reference durable and advance the generation checked by the sweep. A stale sweep must fail even if it runs after the pin is released. A sweep may claim that generation only if the block remains unpinned and unchanged since marking. If deletion won first, upload or restore the block before committing. A grace period alone cannot close the race.

- As an extra precaution, consider only blocks unreferenced in two consecutive sweeps separated by days. This does not replace the atomic pin and generation check.
- Soft delete: move blocks to a quarantine bucket for N days before real deletion; a read of a quarantined block restores it and raises an alert.

Deleting user data is the one irreversible operation in this system, so GC is designed to be slow and wrong only in the safe direction (keeping garbage).
