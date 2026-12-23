# Recovery Drills, Observability and Case Studies

## Regional failover for a single-primary database

A zone failure affects part of a region; a regional failure can remove every zone in it. If healthy zones retain a quorum and sufficient capacity, recover within the region. For a regional outage with a standby elsewhere:

1. Declare the incident and freeze unrelated changes.
2. Fence the original primary and verify that it cannot commit. Do not enable a second writer if fencing is uncertain.
3. Compare the target replica's durable log position with the last known committed position. Apply available logs and establish whether the possible loss meets the RPO. Escalate an unknown or unacceptable gap.
4. Promote the verified target replica under a new epoch and update routing. Scaling compute alone does not transfer write authority.
5. Validate critical reads and guarded writes before gradually restoring traffic.
6. Align outbox and consumer positions with the recovery point. Resume workers with a bounded catch-up rate.
7. Rebuild derived indexes and warm hot cache entries from authoritative records.
8. Reconcile affected orders, payments and events across the disruption window.
9. Verify user-visible correctness and service indicators. Compare measured data loss and downtime with RPO and RTO.
10. Keep the former primary fenced until it is resynchronized. Plan a controlled failback rather than immediately reversing the switch.

Changing DNS does not move all traffic immediately. Account for resolver caching, client behavior and long-lived connections.

## Recovery drill and fault injection

### Failures to rehearse

- Simulate loss of a process, node or availability zone;
- Exercise latency, packet loss, DNS failures and pool exhaustion;
- Rehearse the promotion decision with a lagging standby;
- Clear a rebuildable derived partition;
- Restore the backup at a specified point in time;
- Simulate misconfiguration, certificate expiration and permission revocation;
- Replay dead letters at a bounded rate and verify that no effects occur twice.

### Limiting the impact of a drill

Define the hypothesis, scope, stop conditions, rollback procedure and metrics. Start in an isolated test environment before widening the scope. Verify more than process health:

- User request correctness and SLO;
- Data invariants, row counts/checksums and reconciliation differences;
- Whether retries, circuit breakers and fallback paths behave as expected;
- Measured data loss and time to restore each service tier;
- Whether the on-call staff can complete the recovery using the runbook alone.

## From alerts to recovery actions

Start with these signals:

- User success rate, P95/P99, degraded response rate;
- Timeout rate, error rate and breaker state per dependency;
- Concurrency, connection pool usage, queue length and rejected requests;
- Queue lag and oldest message age;
- Replication lag, primary and replica roles, and failover duration;
- Backup age and restore test results;
- DLQ age, replay progress and reconciliation differences.

An alert that the oldest feed task has exceeded 30 seconds and is still aging signals a freshness problem. Check worker capacity, shard health and available headroom before increasing the catch-up rate. See [News Feed: Observability and Recovery](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/12-observability-and-recovery.md) for the complete case.

## Recovery decisions by failure type

### Recommendation service failure

Slow recommendations can tie up every homepage worker. Give recommendations an isolated concurrency limit and a deadline, for example 100 ms. When the breaker opens, serve popular content instead. After a cooldown, admit a few probes before resuming normal traffic.

**Trade-off:** the homepage stays usable but loses personalization. Bound the age of the fallback list and monitor how often users receive it.

### Ticket inventory primary loses contact

A replica can display a timestamped seat map but must not confirm reservations without authority. Suspend new holds and confirmations. Establish a new leader through the ownership protocol, fence the old one and verify committed state before resuming writes.

**Trade-off:** lower write availability prevents overselling and duplicate confirmations.

### Accidental table deletion

Accidental table deletion can propagate to every online replica. Isolate affected writes, restore to a point before the deletion in a separate environment, recover valid later changes without replaying the mistake and verify invariants before cutover.

**Trade-off**: The closer you get to zero RPO, the more complex the logging and recovery process becomes; continuing writes during recovery also makes merging more difficult.

## Acceptance Checklist

- How does the runbook cover regional failover, bounded catch-up, reconciliation and failback?
- Did measured data loss and recovery time meet the RPO and RTO in the last drill? What remains unresolved?
- Can the time window, shards, tenants and data objects affected by the failure be located?
- After recovery, are business invariants verified instead of just looking at instance health?
- Were the runbooks, permissions and owners actually available at the time of the incident?
