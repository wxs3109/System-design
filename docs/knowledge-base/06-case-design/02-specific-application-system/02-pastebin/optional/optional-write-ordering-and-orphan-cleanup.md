# Optional: Write ordering and orphan cleanup

Deepens section 5 of the [main line](../01-pastebin-the-main-line-of-progressive-design.md).

## 1. Why no transaction

The metadata store and object storage share no transaction. Any order of two writes has a crash window; the design question is which leftover is harmless and how it is found.

| Order | Crash window leftover | Visible? | How found |
|---|---|---|---|
| Metadata `ACTIVE` → blob | Row points to a missing blob | **Yes — reads fail** | Only by reads failing |
| Blob → metadata `ACTIVE` | Orphan blob | No | Bucket listing diffed against metadata |
| `PENDING` row → blob → `ACTIVE` | `PENDING` row ± blob | No | Query `status=PENDING AND created_at < now − 1h` |

The first order violates the invariant. The second and third are both correct; the third trades one extra metadata write for cheap orphan discovery.

## 2. The cleaner

```text
every 10 min:
  for row in PENDING older than 1 h (index on status, created_at):
      delete object content_key (ignore not-found)
      delete row
```

- The 1 h grace exceeds the longest possible create (1 MB upload with retries), so the cleaner never races an in-flight create. If it did, the final conditional `PENDING → ACTIVE` update fails and the API returns an error — still no half-visible paste.
- Deleting the object before the row means a crash between them leaves a `PENDING` row pointing to nothing, which the next run retries.

## 3. Idempotent retry

The idempotency record maps `(owner_or_ip, key) → id`. On retry:

- row `ACTIVE` → return `201` with the same id;
- row `PENDING` and young → re-upload the blob under the same `content_key` (PUT of identical bytes is idempotent) and retry the conditional activation;
- no row → treat as new.

## 4. Checksums

Store `sha256` in metadata at commit; verify when reading from object storage into the content cache. It detects a wrong-key bug, not storage corruption (the object store already checks its own integrity).
