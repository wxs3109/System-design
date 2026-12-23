# Schema evolution and data lifecycle

A safe change must work while old and new code coexist. Define how to migrate existing data, verify the result and retire obsolete representations without breaking recovery.

## Field contracts

Record each field's meaning, type, units, time zone, null semantics, default, writers, readers, sensitivity, retention rules and schema version. A default of `active` can incorrectly activate historical records whose status is unknown. A database default supplies a value, not its business meaning.

## Compatibility risks

| Change | Risk | Safer approach |
|---|---|---|
| Add optional field | Old readers reject unknown fields or new readers encounter missing values | Test both directions and define absence explicitly. |
| Add required field | Old writers omit it | Start optional, upgrade writers and backfill before enforcing. |
| Rename field | Consumers use different names | Add the new field, support both, then retire the old one. |
| Change type or unit | Old values are misinterpreted | Convert explicitly into a new field and reconcile. |
| Delete field | A consumer still reads it | Verify that readers have migrated before stopping writes. |
| Change an enumeration | Old code mishandles a new value | Preserve existing meanings and define safe handling of unknown values. |
| Tighten uniqueness or references | Existing records violate the rule | Find and repair conflicts and prevent new ones before cutover. |

A successful database schema change does not prove application compatibility. Include caches, search indexes, event consumers and offline jobs in the rollout plan.

## Migration stages

### Expand: add compatible structures

Add optional fields, tables or indexes without deleting the old structures. Verify old readers and writers still work.

### Adopt: support both representations

Deploy code that understands both versions. If writers temporarily maintain both, name the authoritative value and define how partial failures are detected and repaired.

### Backfill: convert existing records

Process history in bounded batches. Save checkpoints, allow pausing and make retries idempotent. Keep up with changes made by active writers.

### Verify: reconcile data and invariants

Check coverage, individual fields, uniqueness, references, summaries and business invariants, not just row counts. Isolate records that cannot be converted and resolve discrepancies before switching.

### Cut over: switch reads and write authority

Switch reads only after the target meets the agreed checks. Track the change of write authority separately. Prevent stale writers from updating the old representation and compare results during the rollback window.

### Contract: retire old structures

After consumers have migrated and rollback no longer depends on the old format, stop compatibility writes. Remove obsolete fields, indexes and code in a later release. Keep the means to interpret retained backups and historical events.

## Protecting online updates during backfill

A worker reads version 7 and computes a replacement. Before the worker finishes, a live request commits version 8. An unconditional write would overwrite newer data. Apply the conversion only if the expected source version still matches. On conflict, reread and recompute or skip an already migrated row.

- **Idempotency:** identify work by record, source version and target format.
- **Checkpoint:** persist a safe resume position and track changes after the initial snapshot.
- **Rate limit:** reserve capacity for online traffic.
- **Exceptions:** record failed conversions for repair and retry.
- **Completion:** verify coverage and invariants, including writes that arrived during the scan.

See [idempotency, retries and deduplication](../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md) for replay semantics.

## Invariants before and after cutover

- Each item refers to a workspace in the same tenant.
- Active reservations never exceed inventory.
- Every ready asset references an existing, verified object version.
- Old and new monetary amounts agree after unit conversion and the specified rounding rule.
- Each business key identifies at most one active record.
- Deleted objects remain inaccessible through search and feeds.

Establish a baseline and repeat checks during and after migration. Sampling can expose errors but cannot prove that all permissions, tenant boundaries or amounts are correct. Use full checks or an equivalent reconciliation for critical guarantees.

## Retention and deletion

### Retention versus TTL

Retention defines how long data must be kept. A time to live (TTL) is an expiration mechanism. Specify when the clock starts, when reads must stop, how legal holds work and whether sources, copies and backups expire separately. Verify actual cleanup timing rather than assuming physical removal at the instant of expiry.

### Soft deletion, hard deletion and tombstones

- **Soft deletion** marks a record, for example with `deleted_at`. Ordinary reads must enforce the marker. The retained bytes still exist.
- **Hard deletion** removes the source record. Track references, object versions, indexes and analytical copies separately and preserve required cleanup evidence.
- **A tombstone** records a deleted ID and version. Consumers must compare versions and reject stale updates so that a late event cannot recreate the object. Retain the marker through the replay and recovery window or provide an equivalent safeguard against older data.

### Storage tiers

| Tier | Typical access | Design focus |
|---|---|---|
| Hot | Online requests for frequent reads | Low latency and sufficient capacity |
| Warm | Occasional queries or recent history | Cost vs. query speed balance |
| Cold | Rarely accessed | Recovery time and read charges |
| Archive | Compliance retention; almost no online reads | Lowest cost, clear retrieval process |

Before moving data, agree on retrieval latency, index availability and how callers learn that a restore has finished.

## Replicas, backups, derived data and archives

| Data form | Main purpose | Recovery limits |
|---|---|---|
| Online replica | Serve reads or take over after a failure | Accidental changes may replicate immediately. |
| Backup | Restore an earlier point in time | Requires a tested restore procedure and compatible readers. |
| Derived data | Accelerate searches, feeds or reports | Rebuild from retained facts and versions, not the reverse. |
| Archive | Preserve infrequently accessed history | Retrieval may be slow. Authority depends on the data contract. |

A replica is not an independent backup. A backup is not proof that recovery works. Specify backup expiration, restrictions on changing retained media and how to reapply deletions after restoring an old copy. See [failover and recovery objectives](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md).

## Restoring an older schema

1. Restore into an isolated environment and identify schema and event versions.
2. Run the retained migration path to a supported format.
3. Reapply deletions and permission revocations before reopening reads.
4. Check business invariants and reconcile missing changes.
5. Rebuild search indexes, caches and materialized views from verified data.

## Migration and recovery checklist

- [ ] Test old and new readers and writers against both formats.
- [ ] Separate additive rollout from irreversible cleanup.
- [ ] Make backfill retries safe and verify version checks, checkpoints and exception handling.
- [ ] Reconcile coverage and invariants before and after cutover.
- [ ] Define retention and deletion for sources, derived records, blobs and backups.
- [ ] Test archive retrieval, tenant deletion and restoration from an older backup.
