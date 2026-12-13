# Key-Value Store: Parking Lot

These topics are not required to complete the case. Reopen one only when its condition holds.

## 1. Multi-region replication

Reopen when: users in several regions need local-latency writes or the store must survive a full region loss with RPO near zero.

Decide first: per-region quorum (`LOCAL_QUORUM`) with asynchronous cross-region replication, or synchronous cross-region quorum (adds 50–150 ms per write). Conflicts between regions become normal, not rare, so the conflict policy must be chosen deliberately. See [Cell and multi-region topology](../../../05-general-design-patterns/09-cell-and-multi-region-topology/README.md).

## 2. Transactions and compare-and-set

Reopen when: a caller needs uniqueness, conditional writes or multi-key atomicity.

Options: Paxos/Raft per key for CAS, or a range-partitioned consensus store with distributed transactions (two-phase commit over Raft groups, timestamp ordering). This is a different system, not a feature flag.

## 3. Secondary indexes and range scans

Reopen when: queries by a value attribute or by key range become core.

Local (per-node) secondary indexes need scatter-gather; global indexes need their own partitioning and asynchronous maintenance. Range scans push toward range partitioning.

## 4. Backup, restore and tiered storage

Reopen when: accidental deletes or corruption must be recoverable (replication copies mistakes too), or cold data dominates cost.

Snapshot SSTables plus commit log archival for point-in-time restore; move cold SSTables to object storage.

## 5. Production operations

Reopen when: the goal becomes running the store as a product: online schema of keyspaces, per-tenant quotas, rolling upgrades with mixed versions, repair scheduling, observability dashboards.

## Reopening rule

A topic enters the main line only if it changes the architecture, an invariant, the dominant capacity or the failure semantics, and you can name the concrete failure that happens without it.
