# Optional: Write ordering and orphan cleanup

Review [metadata and blob ordering](../01-pastebin-the-main-line-of-progressive-design.md#5-pressure-1--separate-metadata-from-content) before this exercise.

## 1. Why no transaction

The metadata store and object storage share no transaction. Any order of two writes has a crash window; the design question is which leftover is harmless and how it is found.

| Order | Crash window leftover | Visible? | How found |
|---|---|---|---|
| Metadata `ACTIVE` → blob | Row points to a missing blob | **Yes — reads fail** | Only by reads failing |
| Blob → metadata `ACTIVE` | Orphan blob | No | Bucket listing diffed against metadata |
| `PENDING` row → blob → `ACTIVE` | `PENDING` row ± blob | No | Query `status=PENDING AND created_at < now − 1h` |

The first order violates the invariant. The second and third are both correct; the third trades one extra metadata write for cheap orphan discovery.

## 2. The cleaner

1. Every ten minutes, use the `(status, created_at)` index to find `PENDING` uploads older than the one-hour grace period.
2. Conditionally change each expired attempt from `PENDING` to `DELETED`, checking that `content_key` still matches the value seen by the scan. If activation won the race, skip it.
3. Delete only the object for the claimed attempt. Retry incomplete cleanup from the tombstone. Reconcile late uploads against object inventory.

A grace period reduces races; the conditional transition prevents a cleaner from deleting an active blob.

## 3. Idempotent retry

The idempotency record maps `(caller_id, key) → id`. On retry:

- row `ACTIVE` → return `201` with the same id;
- row `PENDING` and young → re-upload the blob under the same `content_key` (PUT of identical bytes is idempotent) and activate only if the row is still `PENDING` with that `content_key`;
- expired or deleted attempt → return its recorded outcome while the idempotency key is retained. Start a new attempt only with a new key.

## 4. Checksums

Verify the stored digest when loading an object into the cache. A mismatch detects incorrect bytes, including a wrong object or data corruption, but does not identify the cause.
