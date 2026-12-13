# File Sync: Case Review

## Conclusion

The outline became a pressure-driven case. Kept from the outline: Multi-device State Sync archetype, durability → conflict correctness → privacy priority, files up to 100 GB with resumable chunked upload, RPO ≈ 0 for confirmed versions, 99% of online devices see metadata changes within 10 s, file-level optimistic concurrency with two explicit versions on conflict, and revocation blocking new metadata and signed URLs within 60 s with short-lived, object-scoped URLs.

Default path:

```text
README → 01 Progressive Design Mainline → 02 Review and Practice → stop
```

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
| Metadata | ~1.5T file rows, ~4.5T with versions |
| Connections | ~100M concurrent, ~1,000 notification nodes |
| Block size | 4 MB fixed (basic); CDC average ~4 MB in optional |
| Retention | Trash and versions 30 days; journal 90 days; signed URL ≤ 15 min |

## Known uncertainties

Dedup savings depend heavily on the user population; the 20–30% figure is a planning guess. Per-shard commit ceilings depend on the database chosen.
