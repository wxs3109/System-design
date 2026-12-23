# Evolution and Data Migration

Suppose a catalog must move to a new database. If the copy fits a maintenance window, pause writes, copy the data, verify it and switch. Online migration saves downtime but introduces two versions, replication lag and the need to account for every write during cutover and rollback.

## Choosing the migration boundary

Use online migration when the copy exceeds permitted downtime, writes cannot stop for the whole copy, or the replacement needs a gradual rollout. Choose a stable unit such as a tenant, region or key range. Two requests for the same object must agree on its write authority, even during a percentage rollout.

For each unit, identify one authoritative writer at a time. Preserve historical records in scope and every subsequent committed change, including deletions and permission revocations. A successful API response means the current authority has committed the write, not that the target has caught up.

## Components and migration state

| Component | Responsibilities |
|---|---|
| Source and target | Accept authoritative writes only under the current ownership rules |
| Backfill workers | Copy a consistent snapshot in resumable, rate-limited partitions |
| Change capture | Retain and deliver committed changes across the snapshot boundary |
| Migration controller | Persist scope, owner, phase, checkpoints, errors, validation results and routing epoch |
| Validator | Compare records and business invariants; block an unsafe transition |
| Router | Follow the approved assignment and attach the routing epoch |

A watermark identifies a precise processing boundary, such as the last contiguous source log position applied per partition. A percentage complete cannot tell a restarted worker which changes remain.

## Copying history without losing live changes

1. **Expand.** Make both versions understand compatible APIs, events and [schemas](../../03-data-and-storage/09-schema-evolution-and-data-life-cycle/README.md). Keep the source authoritative.
2. **Capture a boundary.** Arrange change retention before scanning. Record a snapshot and matching log positions so no committed change falls into a gap.
3. **Backfill.** Copy by stable key. Persist partition checkpoints and failed keys. Make the copy safe to pause and retry.
4. **Catch up.** Apply inserts, updates, deletions and access changes since the snapshot. Track lag and ensure the source retains the log long enough.

### Preventing stale writes and resurrection

A worker reads version 7, then a live change deletes the record at version 8. If the target physically removes the row and forgets its version, the delayed copy can recreate it.

Propagate and retain a **tombstone or deletion version** until no older backfill, replay, retry or restored copy can reintroduce the value. Apply a full record only if its source version is newer, using an atomic condition. Replaying an identical version is a no-op. Investigate conflicting values at the same version. For incremental deltas, preserve order and repair gaps rather than discarding required earlier operations.

### Why two independent writes are fragile

Without a shared transaction, one write can commit while the other times out. Prefer one authoritative commit plus recoverable change capture. If temporary dual writes are unavoidable, define which commit determines success, where repair intent is stored, how retries are deduplicated and which side wins a conflict. Bound the rollout and reconcile both copies.

## Verifying data and behavior before cutover

Tie every comparison to a snapshot and applied change positions. Equal row counts can hide both missing keys and extra rows.

- **Coverage:** check all partitions, key sets and unresolved exceptions.
- **Records:** compare versions, checksums and deletion status.
- **Relationships:** test references, uniqueness, monetary totals, tenant isolation and access rules. Sampling alone cannot establish critical invariants.
- **Behavior:** compare representative queries, ordering, pagination, authorization and errors.

### Shadow reads versus fallback

A shadow read returns the original result and compares it with a side-effect-free request to the target. Cap shadow load, preserve authorization and audit boundaries, and normalize nondeterministic fields. Distinguish different observation times from logic errors.

A dual read may serve the target result and fall back to the source. Only do this if the source is still valid for that request. A missing target record may represent a deletion, not a migration gap. Measure fallback frequency and set an exit date so it cannot conceal missing data.

## Transferring write authority and rolling back

Start with a canary tenant. Verify coverage, lag, latency, capacity and error thresholds, and confirm that operators can pause the rollout. Shift eligible reads first if their freshness contract allows it.

1. Fence the old writer for the selected tenant and drain in-flight writes. Record the final committed boundary.
2. Catch up through that boundary and verify all critical invariants. Low average lag is not enough.
3. Assign the target a new epoch and route writes to it. Enforce epochs at the write boundary so stale routers cannot keep writing to the source.
4. Observe the tenant before expanding. Keep the old system compatible and provisioned throughout the rollback window.

**Rollback after new writes is a second handoff.** Reverse-synchronize new commits to the old system, or freeze writes and copy the missing changes. In either case, fence and drain the new writer, reconcile through its final commit and verify the old system **before** restoring its authority under a fresh epoch. If the old schema cannot represent the new writes, pause and repair forward rather than switching back blindly.

## Recovering from interrupted migration

| Failure | Recovery | Evidence |
|---|---|---|
| Interrupted backfill | Resume from partition checkpoints | Complete key coverage |
| Growing change backlog | Throttle copies and expand consumers | Lag falls within retention limits |
| Missing deletes | Replay tombstones and scan for discrepancies | Deleted data stays hidden |
| Shadow mismatch | Isolate timing, schema or logic differences | Equivalent behavior at matching versions |
| Partial rollout failure | Pause expansion and identify each tenant's writer | Routing epoch matches actual commits |
| Late source write | Reject stale epochs and reconcile any accepted writes | No unexplained source commits |
| Rollback requested | Synchronize and verify before restoring authority | Both sides agree through the final boundary |

Retire the old route, compatibility code and storage only after all callers have migrated, reconciliation has passed and the rollback window has closed. This final removal is the **contract** phase of expand-and-contract.

## Incremental replacement and its costs

The strangler fig pattern replaces a system by routing one business capability at a time to a new implementation. First establish clear ownership. Bidirectional calls and duplicated business rules make it hard to prove that an old component can be removed.

| Benefit | Cost |
|---|---|
| Shorter downtime | Operating two versions |
| Real traffic comparisons | Shadow traffic and validation capacity |
| Smaller failure scope | Per-tenant routing and durable migration state |
| Reversible cutover | Standby capacity and reverse synchronization |

### Example migrations

- **Database:** backfill, catch up and cut over tenant by tenant.
- **Search index:** rebuild from source, compare queries and switch the read alias.
- **Monolith:** transfer one capability and its write ownership at a time.
- **Objects:** copy immutable versions, verify checksums and update metadata references before cleanup.
- **Tenant placement:** use a [cell migration](../09-cell-and-multi-region-topology/README.md#moving-a-tenant-between-cells) and check tenant-level integrity.

## Interview checklist

- [ ] Would a maintenance window suffice?
- [ ] Which system owns each tenant's writes in each phase?
- [ ] Can the copy restart without losing changes or resurrecting deleted data?
- [ ] What evidence permits expansion, and which signals pause it?
- [ ] How are writes made after cutover preserved during rollback?
- [ ] When is it safe to retire the old path?

[More design patterns](../README.md)
