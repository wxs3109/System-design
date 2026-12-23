# Optional: Expiry, delete and burn after reading

Review [expiry and deletion](../01-pastebin-the-main-line-of-progressive-design.md#8-pressure-4--expiry-deletion-and-take-down) before this exercise.

## 1. Logical versus physical deletion

| Step | Who | When | Guarantee |
|---|---|---|---|
| Logical: reads return 404 | Read-time check of `status` / `expires_at` | Immediately at origin; ≤ 5 min through caches | The user-visible contract |
| Mark `DELETED` | Sweeper or delete API | Seconds to minutes | Lets indexes and caches converge |
| Delete blob | Sweeper | Minutes | Storage reclaimed |
| Delete row | Sweeper after a grace period (e.g., 7 days) | Days | Keep a tombstone through the retry window; undo also requires retaining the blob |

## 2. Capping cache lifetimes by expiry

For a public paste expiring in two minutes, a fresh 300-second TTL allows three minutes of stale reads. Use the smaller of the remaining expiry time and the five-minute deletion budget minus metadata age. Round down, reserve clock-skew margin and never serve expired entries.

## 3. Sweeper throughput

~6 M expirations/day ≈ 70/s average, with peaks when many "10 min" pastes from a peak hour expire together (≤ 1,000/s, the create peak). The sweeper works in bounded batches from the `expires_at` index and must tolerate lag: correctness does not depend on it, only storage cost does.

## 4. Take-down

A take-down sets `TAKEN_DOWN`, deletes the metadata cache entry and purges the CDN URL. The content blob is kept under legal hold if required instead of deleted — which is why lifecycle rules on the bucket cannot be the deletion authority.

## 5. Burn after reading

After authorization, claim the paste atomically on the primary:

```sql
UPDATE paste_meta
SET status = 'DELETED'
WHERE id = :id AND status = 'ACTIVE' AND burn_after_reading
  AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
RETURNING content_key;
```

One row wins the read. Fetch the blob and send it before cleanup can reclaim it. Zero rows means the paste is unavailable; return 404.

- The claim must hit the metadata primary, not a replica or cache.
- `Cache-Control: no-store` on the response.
- If the reader's connection drops after the claim, the paste is lost. An alternative — claim with a short lease, confirm after delivery — just moves the window to "two readers within the lease". Pick at-most-once and say so.
- Link-preview bots: require a confirmation POST before the claim.
