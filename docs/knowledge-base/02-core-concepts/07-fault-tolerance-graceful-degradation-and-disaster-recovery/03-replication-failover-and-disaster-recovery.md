# Replication, Failover and Disaster Recovery

## Failover and split brain

Failover transfers authority to another replica. Detect the failure, fence the old primary, check the candidate's replication position, promote it and verify routing and business correctness. Overly sensitive detection triggers unnecessary failovers; slow detection prolongs downtime.

### Fencing the old primary

Lease expiry alone cannot stop a paused writer. Install a higher epoch at the protected store before enabling a new writer. Validate the epoch atomically with each write and reject older tokens.

### The trade-off between synchronous and asynchronous replication

| Replication method | Advantages | Costs |
|---|---|---|
| Synchronous replication | Durable acknowledgments across independent domains can protect committed writes if failover preserves them. | Commit waits for required acknowledgments and can stall without them. |
| Asynchronous replication | The primary can acknowledge a local commit. | Promoting a lagging replica can lose acknowledged writes. |

For payment ledgers and ticket inventory, name the failure domains that must durably record a write before success. A feed cache may need no replication if rebuilding it from the authority meets the recovery target.

## RPO and RTO

- **Recovery point objective (RPO):** maximum tolerable data loss expressed as time. A five-minute RPO requires recovery to a point no more than five minutes **before** the disruption.
- **Recovery time objective (RTO):** target time from disruption to restoring a specified level of service. A one-hour target for core writes need not include every derived feature.

Specify three more constraints:

- **Maximum tolerable downtime:** leave a margin between the recovery target and the business limit.
- **Recovery tiers:** set separate targets for read-only access, critical writes and full service.
- **Data classes:** distinguish irreplaceable records from derived indexes and disposable caches.

### Example News Feed recovery targets

| Data | Example targets | Recovery methods |
|---|---|---|
| Posts and follow relationships | RPO at most five minutes, RTO under one hour | Cross-zone replicas plus backups and logs outside the affected region for regional recovery |
| Outbox and jobs | Same recovery point as the corresponding facts, RTO under one hour | Restore atomically with the facts or regenerate missing work from durable records |
| Timeline/FeedItem derived index | RPO can be relaxed, recovery within hours | Snapshot + event replay + reconciliation |
| Cache | No durability commitment; warm hot keys first | Rebuild from persistent storage |

**Restore authoritative data first, then rebuild derived views and warm the cache.** See [News Feed: regional failover](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/13-migration-disaster-recovery-and-acceptance-from-07-to-08.md#regional-failover-sequence).

## Replication, backup and reconciliation

| Mechanism | What it protects | Limitation |
|---|---|---|
| Online replica | Fast failover after node loss | Accidental deletion can propagate to every replica. |
| Snapshot | Restore a consistent point in time | Changes after the snapshot require retained logs. |
| Backup plus retained transaction logs | Point-in-time recovery | Missing logs, keys or restore procedures can prevent recovery. |
| Immutable/offline backups | Ransomware, malicious deletions, permission incidents | Slow recovery times |
| Reconciliation and verification | Silent omissions, derived data errors | Unable to recover without a reliable source of truth |

A backup plan must contain at least:

- Backup objects, frequency, retention period and region;
- Encryption keys and key recovery methods;
- Integrity checks and regular restore drills;
- Schemas, configuration, queue positions and objects outside the database;
- Restore order, owners, access requirements and runbooks;
- How deletion/privacy requirements are implemented in backup retention.

A successful backup job does not prove recoverability. Restore in isolation, verify the data and measure both the latest recoverable point and the time to restore service.

## Common disaster recovery topologies and trade-offs

| Model | Features | Costs and Risks |
|---|---|---|
| Backup and restore | Provision an environment and restore from backups | Low standby cost, typically the slowest recovery |
| Pilot light | Keep core data in the recovery region and start compute on demand | Verify configuration and startup time. |
| Warm standby | Run a smaller copy of the stack in the target region | Test how quickly it can scale to production load. |
| Full-capacity active/passive | Keep a ready standby with little or no live traffic | High idle cost, less scaling during failover |
| Active/active | Multiple regions serve traffic concurrently | Potentially fast recovery but difficult routing, ownership and conflict resolution |

Don’t choose Active/Active just for “zero downtime.” If the business has an indivisible global inventory or ledger, multi-master conflict handling may be more risky than briefly rejecting writes.

## Disaster recovery checklist

- How does failover fence the old primary and prevent two writers?
- Which independent failure domains must acknowledge a commit?
- What data loss and downtime are acceptable for authoritative facts, indexes and caches?
- Was the backup actually restored, and can the keys and schema be restored as well?
- What are the true costs and consistency penalties of current disaster recovery topologies?
