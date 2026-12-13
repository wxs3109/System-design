# Optional: Expiry, delete and burn after reading

Deepens section 8 of the [main line](../01-pastebin-the-main-line-of-progressive-design.md).

## 1. Logical versus physical deletion

| Step | Who | When | Guarantee |
|---|---|---|---|
| Logical: reads return 404 | Read-time check of `status` / `expires_at` | Immediately at origin; ≤ 5 min through caches | The user-visible contract |
| Mark `DELETED` | Sweeper or delete API | Seconds to minutes | Lets indexes and caches converge |
| Delete blob | Sweeper | Minutes | Storage reclaimed |
| Delete row | Sweeper after a grace period (e.g., 7 days) | Days | Allows undo of accidental owner deletes, if offered |

## 2. Capping cache lifetimes by expiry

For a public paste expiring in 2 minutes, `max-age=300` would let the CDN serve it 3 minutes after expiry. Set `max-age = min(300, expires_at − now)`. This is free and makes expiry exact at the edge, apart from clock skew between origin and edge (seconds).

## 3. Sweeper throughput

~6 M expirations/day ≈ 70/s average, with peaks when many "10 min" pastes from a peak hour expire together (≤ 1,000/s, the create peak). The sweeper works in bounded batches from the `expires_at` index and must tolerate lag: correctness does not depend on it, only storage cost does.

## 4. Take-down

A take-down sets `TAKEN_DOWN`, deletes the metadata cache entry and purges the CDN URL. The content blob is kept under legal hold if required instead of deleted — which is why lifecycle rules on the bucket cannot be the deletion authority.

## 5. Burn after reading

```text
claim:  UPDATE paste_meta SET status = DELETED
        WHERE id = :id AND status = ACTIVE AND burn_after_reading
        → 1 row: this reader wins, fetch blob, respond, then delete blob
        → 0 rows: 404
```

- The claim must hit the metadata primary, not a replica or cache.
- `Cache-Control: no-store` on the response.
- If the reader's connection drops after the claim, the paste is lost. An alternative — claim with a short lease, confirm after delivery — just moves the window to "two readers within the lease". Pick at-most-once and say so.
- Link-preview bots: require a confirmation POST before the claim.
