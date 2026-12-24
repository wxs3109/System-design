# Pastebin: Case review

## Design question

Can the metadata authorize a read before its blob exists, or after the paste expires?

[Scope](README.md) · [Worked design](01-pastebin-the-main-line-of-progressive-design.md) · [Practice](02-pastebin-review-and-practice.md)

## Main-line causal chain

| Pressure | Mechanism |
|---|---|
| 60 TB/year of blobs bloat the database | Metadata / content separation + object storage |
| Two stores, one logical version | Write ordering: `PENDING` metadata, then the blob, then `ACTIVE` makes it visible |
| Reads at 10 k/s and viral pastes | Cache metadata, CDN only for PUBLIC |
| Private and unlisted access | Check private ACLs, randomize unlisted IDs and avoid shared caching |
| Expiry, delete, take-down within 5 min | Read-time check + sweeper + purge |
| Anonymous abuse | Rate limit + async moderation |

## Isolated

- [Write ordering and orphan cleanup](optional/optional-write-ordering-and-orphan-cleanup.md)
- [Expiry, delete and burn after reading](optional/optional-expiry-delete-and-burn-after-reading.md)

## Left out

Editing and versions, search, large files, CDN for unlisted, multi-Region: [Parking Lot](PARKING-LOT.md).

## Completion judgment

A learner who can derive the split, the write ordering, visibility-aware caching and the 5-minute deletion bound from a single table has finished this case.
