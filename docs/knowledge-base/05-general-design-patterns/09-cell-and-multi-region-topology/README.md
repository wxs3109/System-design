# Cells and Multi-Region Topologies

A cell is a self-contained serving unit for a subset of users or tenants. Its purpose is to limit the blast radius: **a failed cell may affect every tenant it hosts**, but should not bring down other cells. A region is a geographic deployment boundary. Multiple cells can share one region, and several regions can still share a single point of failure.

## Choosing an isolation boundary

Start with one region, redundancy across availability zones and a tested recovery procedure. Add cells if one deployment has too much capacity or too many tenants at risk. Add regions for measured latency, residency or [disaster recovery](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/README.md) requirements.

Isolate the resources that actually fail together: compute, cache, queues, workers, storage and dependency quotas. Sharing a database or requiring every request to query a global controller can turn a cell outage into a system-wide incident.

## Routing and ownership

| Component | Responsibilities | Key state |
|---|---|---|
| Global router | Choose an eligible region | Health, placement and residency policy |
| Cell directory | Resolve tenant placement | Home region, cell ID and routing epoch |
| Cell router | Route to the assigned serving unit | Assignment version and capacity |
| Cell | Serve requests and background work | Business state and local resources |
| Control plane | Assign, migrate and retire cells | Desired placement, migration phase and audit history |
| Replication pipeline | Transfer eligible data | Positions, versions and backlog |
| Failover controller | Coordinate ownership changes | Evidence, fencing epoch and transition phase |

A routing epoch is a version of the assignment. Keep residency restrictions, allowed destinations, write ownership and migration status with the assignment. Check that the destination supports the required data and service versions.

### A request to a tenant's home cell

1. Validate tenant context and resolve the current assignment. Proximity alone cannot determine data ownership.
2. Route to the home region and cell with the assignment version.
3. Recheck tenant authorization and ownership at the service and data boundaries. Routing alone does not provide [tenant isolation](../../03-data-and-storage/08-multi-tenant-data-layout/README.md).
4. Reject a stale write or redirect the caller to a verified current assignment. Report business success only after the required authoritative commit.

Cache versioned directory entries to avoid a synchronous global dependency. During a control-plane outage, continue only operations whose ownership and access rules remain valid. Pause unsafe placement changes.

## Regional write models and network partitions

| Topology | Write policy | Main trade-off |
|---|---|---|
| Active-passive | Primary region owns writes | Clear ownership, but promotion takes time and replicas may lag |
| Read-local, write-home | Each object has a fixed home region | Faster local reads, potentially stale data and remote writes |
| Active-active | Regions serve writes for separate keys or accept concurrent updates under a conflict policy | Better local availability, harder global constraints and reconciliation |

**Single-writer ownership applies per object or partition when the chosen model requires it.** A globally active-active service can still route each account to one writer. If several regions may update the same object during isolation, specify which operations can merge, how to detect conflicts and how to preserve invariants. See [consistency under partition](../../02-core-concepts/03-cap-and-consistency-model/02-cap-partition-and-pacelc.md).

### What can continue during isolation?

| Operation | Possible policy | Limit or consequence |
|---|---|---|
| Public content | Serve a verified local copy | For a five-minute bound, stop serving once the last confirmed source freshness exceeds five minutes. Without a cutoff, staleness is unbounded. |
| Personalized feed | Omit new candidates | Results may be incomplete; still enforce current access rules |
| Post creation | Require the home region or accept a durable pending request | Pending is not published; deduplicate and order it later |
| Permission changes | Contact the owner or fail closed | Never grant access based on an unverifiable stale decision |
| Inventory or balance deduction | Require the designated writer in this design | Refuse if exclusive ownership cannot be established |
| Telemetry | Buffer locally and forward later | Specify capacity, retention and possible loss |

## Failover and failback for a single writer

1. Confirm failure with multiple signals. Estimate the target's replication lag and compare the possible data loss with the recovery point objective (RPO).
2. Fence the previous writer. The storage or write authority must reject obsolete ownership tokens even if the old region is still running. A DNS change alone is insufficient.
3. Verify the target's committed position, residency, capacity and business invariants. If ownership or loss cannot be established safely, pause promotion and escalate.
4. Promote the target under a new epoch, update the directory and route a small amount of traffic. Check latency, errors and invariants before expanding.
5. Keep the returning region fenced. Reconcile divergent records, resynchronize it and validate the result. Treat failback as another controlled handoff, not an automatic return to the old route.

Automatic promotion is appropriate only when evidence and fencing rules are reliable. If a mistaken promotion is worse than temporary unavailability, require explicit approval.

## Moving a tenant between cells

Reserve capacity and verify residency before copying the tenant's snapshot. Retain and apply later changes, then compare keys, versions and business invariants. Freeze or fence source writes and reconcile through the final committed position before assigning a new epoch to the destination.

Old clients, cached routes and delayed messages may continue to address the source. Check assignment versions at both ends. Keep rollback capacity until the observation window closes; preserve writes accepted by the destination before switching back. See [migration cutover and rollback](../10-evolution-and-data-migration/README.md#transferring-write-authority-and-rolling-back).

## Cross-cell dependencies and spare capacity

Keep versioned reference data local. Move tenant creation and configuration changes off the request path. Aggregate search, usage and analytics asynchronously under a freshness target. Truly global constraints, such as unique names or strict quotas, may still require coordination; account for that dependency explicitly.

If every cell is full, none can absorb a failed neighbor. Estimate takeover demand for a cell, zone and region separately. Verify real quotas, connection limits, cache warm-up time and database capacity. Decide which workloads can be shed, which tenants need reserved capacity and whether a large tenant warrants a dedicated cell.

## Recovery drills and interview questions

| Failure | Observable symptom | Recovery |
|---|---|---|
| Cell overload | Local tail latency and rejections rise | Contain demand, expand capacity and restore traffic gradually |
| Directory outage | New assignments cannot be resolved | Use safe cached assignments and suspend migrations |
| Stale route | Request reaches the old cell | Reject the obsolete epoch and refresh placement |
| Regional partition | Home writes fail or replication stalls | Apply the operation-specific policy |
| Insufficient headroom | New owner overloads after promotion | Prioritize essential work and shed optional load |

Measure actual recovery time against the recovery time objective (RTO), possible data loss against the RPO, and the affected tenant set. Track errors, utilization, replication backlog, routing mismatches and reconciliation differences by region, cell and operation. Verify exclusive ownership where required and conflict resolution where concurrent writes are allowed.

1. Which shared dependency could defeat cell isolation?
2. What can continue when the directory or home region is unavailable?
3. Which operations need a single writer, and who rejects stale writes?
4. How much spare capacity is usable before autoscaling completes?
5. What evidence permits gradual traffic restoration and eventual failback?
