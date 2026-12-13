# Pastebin: Case review

## Conclusion

The case was a short outline. It is now a full case. Original decisions are kept: Read-heavy Content Store archetype; durability → access control → abuse priority; content, visibility, expiry and deletion as one logical version (now: metadata is the sole authority, blobs are immutable); 1 MB basic limit with a separate direct-upload path for larger content; public read P99 < 200 ms; private fail-closed; RPO < 1 min, RTO < 1 h; disappearance within 5 min. The original interview question (one-time reading, encrypted sharing, version history) is answered by burn-after-reading in the main line, client-side encryption in section 9, and version history in the Parking Lot.

Default path:

```text
README → 01 main line → 02 review and practice → stop
```

## Main-line causal chain

```text
One table with TEXT
→ metadata / content split
→ PENDING → blob → ACTIVE ordering
→ metadata + small-content cache, CDN for public only
→ fail-closed private reads, unguessable IDs
→ read-time expiry + sweeper + bounded caches
→ burn-after-reading via conditional update
→ rate limits, async moderation, sandbox domain
```

## Isolated

- [`optional/optional-write-ordering-and-orphan-cleanup.md`](optional/optional-write-ordering-and-orphan-cleanup.md)
- [`optional/optional-expiry-delete-and-burn-after-reading.md`](optional/optional-expiry-delete-and-burn-after-reading.md)

## Left out

Editing and versions, search, large files, CDN for unlisted, multi-Region: [Parking Lot](PARKING-LOT.md).

## Completion judgment

A learner who can derive the split, the write ordering, visibility-aware caching and the 5-minute deletion bound from a single table has finished this case.
