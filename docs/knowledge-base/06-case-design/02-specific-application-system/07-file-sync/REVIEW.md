# File Sync: Case Review

## Design question

How can a device resume a large upload without losing an offline edit on another device?

[Scope](README.md) · [Worked design](01-file-sync-progressive-design-mainline.md) · [Practice](02-file-sync-review-and-practice.md)

## Core content

- Separation of metadata and content; commit after blocks.
- Content-addressed blocks, resumable direct upload, dedup scope and its privacy limit.
- Per-namespace journal, cursor, long-poll hint.
- CAS on base revision and conflict copies; delete-versus-edit rule.
- Sharding by namespace, hot shared folders.
- ACL fail-closed, revocation boundary, trash, versions, conservative block GC.

## Moved out

- Content-defined chunking and GC mechanics → [optional chunking](optional/optional-chunking-dedup-and-block-gc.md).
- Client three-tree reconciliation → [optional client sync engine](optional/optional-client-sync-engine.md).
- Co-editing, E2EE, multi-region writes, LAN sync, compliance → [Parking Lot](PARKING-LOT.md).

## Numbers to keep consistent

| Number | Value |
|---|---|
| Users | 500M registered, 100M DAU, 2.5 devices each |
| Commits | 2B/day, ~23k/s avg, ~70k/s peak |
| Upload | ~2 PB/day ≈ 23 GB/s |
| Stored | ~1 EB logical |
| Metadata | ~300B file rows, ~360B with 30 days of versions ≈ 36 TB before inactive users, indexes and logs |
| Connections | ~100M concurrent, ~1,000 notification nodes |
| Block size | 4 MB fixed (basic); CDC average ~4 MB in optional |
| Retention | Trash and versions 30 days; journal 90 days; signed URL ≤ 15 min |

## Known uncertainties

Dedup savings depend heavily on the user population; the 20–30% figure is a planning guess. Per-shard commit ceilings depend on the database chosen.
