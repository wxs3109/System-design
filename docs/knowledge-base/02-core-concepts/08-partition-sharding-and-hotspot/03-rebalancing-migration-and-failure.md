# Rebalancing Shards and Recovering Interrupted Migrations

## Why a snapshot alone loses writes

1. The source captures a snapshot.
2. A client commits an update at the source.
3. The target loads the earlier snapshot.
4. Routing moves to the target without replaying the update.

The acknowledged update is missing. Allowing two writers instead can create conflicting histories.

## Online migration protocol

1. **Prepare:** create a target replica and persist the migration ID and epoch.
2. **Snapshot:** copy a consistent snapshot with its exact log position.
3. **Catch up:** replay later committed changes idempotently, including deletions.
4. **Validate:** compare row counts, checksums, invariants and sample queries at a common watermark.
5. **Cut over:** fence source writes, capture the final commit position and replay through it. Verify the target before granting the new epoch and publishing the route.
6. **Redirect:** reject stale writes and return updated routing information to old clients.
7. **Clean up:** keep the source read-only through the validation and rollback window.

A brief write pause simplifies ownership transfer. Independent dual writes need explicit ordering, deduplication, conflict resolution and rollback rules. After the target accepts writes, failback requires resynchronizing the old source and transferring authority again.

## Correctness during migration

- **Routing:** version both cached routes and the authoritative placement map;
- **Single writer:** accept commits only from the owner of the current epoch;
- **Replay:** make log application idempotent;
- **Deletion:** migrate tombstones so replay cannot restore deleted records;
- **Verification:** check invariants and key indexes as well as counts;
- **Rollback:** keep the former source read-only until it catches up and regains authority;
- **Rate limits:** reserve network and I/O capacity for live traffic.

## Recovering an interrupted migration

Persist each phase and its checkpoint so a restart can safely repeat incomplete steps:

| Failure moment | Recovery actions |
|---|---|
| Snapshot interruption | Resume at a verified checkpoint or restart the copy idempotently. |
| Catch-up interruption | Resume from the last durable offset. |
| Source failure before cutover | Elect only a replica with the required committed state. Otherwise pause writes. |
| Target failure after cutover | Fence the failed owner and promote only a replica with the required committed data under a new epoch. |
| Control plane unavailable | Freeze ownership changes. Use cached routes only while the destination can verify its authority. |

A timeout is not proof that the source stopped writing. Verify fencing before enabling the target.

## Rebalancing Strategy

Equal partition counts do not imply equal load. Weigh these factors before moving data:

- Storage bytes and growth rate;
- Read and write QPS, CPU and IOPS;
- P99 and queue length;
- Tenant priorities and fault domains;
- Migration costs versus current recovery traffic.

Avoid frequent moves back and forth: set a hysteresis threshold, minimum dwell time, and maximum migration amount per round. Automatic balancing requires a pause switch and audit records.

## Verify migration is complete

Verify that the target contains every committed change through the cutover watermark. Check sampled reads, counts, uniqueness constraints, p99 and errors. Wait out stale route caches and retry windows before retiring the source.

Please refer to [News Feed: Online Migration and Consistency Verification](../../06-case-design/02-specific-application-system/03-news-feed/07-sharding-extension-news-feed/04-online-migration-and-consistency-verification.md).
