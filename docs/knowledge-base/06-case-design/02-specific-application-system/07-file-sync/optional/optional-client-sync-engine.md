# Optional: Client Sync Engine

Review [the change journal](../01-file-sync-progressive-design-mainline.md#6-pressure-devices-need-to-know-what-changed), [offline conflicts](../01-file-sync-progressive-design-mainline.md#8-pressure-concurrent-offline-edits) before this exercise.

## 1. Three trees

A robust client keeps three views per namespace:

| Tree | Meaning |
|---|---|
| Remote | Server state as of the device's cursor |
| Local | What is on disk now (from filesystem watcher plus periodic scan) |
| Synced (base) | The last state both sides agreed on |

For each file_id, compare all three:

| Local vs base | Remote vs base | Action |
|---|---|---|
| same | same | nothing |
| changed | same | upload (commit with base_rev) |
| same | changed | download and apply |
| changed | changed | conflict: commit gets `CONFLICT`; keep local as conflicted copy |
| deleted | changed | restore remote version (edit wins over delete) |
| changed | deleted | re-create on server as a new file (edit wins) |

Without the base tree the client cannot tell "I deleted it" from "it was never downloaded".

## 2. Applying remote changes safely

- Download to a temporary file, verify block hashes, then atomically rename into place.
- Before overwriting, re-check that the local file has not changed since the planner ran; if it has, treat it as a conflict.
- Use file_id, not path, for moves and renames so a rename plus a concurrent edit is applied as one file.

## 3. Ordering and crash safety

- Apply journal entries in order, then persist the new cursor **after** applying; a crash replays entries, so application must be idempotent (applying "rev 8" when rev 8 or a later one is already present is a no-op).
- The local database (base tree and cursor) is updated transactionally with the operation's completion.

## 4. Filesystem realities

Case-insensitive filesystems (two server files differing only by case), invalid characters on some OSs, path length limits, symlinks and files locked by other applications all need explicit rules; the usual answer is to sync them under a modified local name and keep the server name unchanged.

## 5. Bandwidth control

Upload and download queues with priorities (small and recently edited files first), throttling settings, and pausing on metered networks. Large files upload in parallel blocks, bounded per device to avoid saturating the user's link.
