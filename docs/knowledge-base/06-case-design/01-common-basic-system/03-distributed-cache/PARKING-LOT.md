# Distributed Cache: Parking Lot

The following topics are not required for completion of this case. Reopen only when real contract or measurement bottlenecks arise.

## 1. Stronger Cache-Source consistency

Reopening conditions: The declared TTL / Staleness Window can no longer meet business requirements such as permission revocation, configuration or price.

At that time, decide whether you really need Read-your-writes, bounded staleness, or linearizable reads, and then evaluate Version Floor, reliable invalidation events, or direct authoritative reads. Don't think of "double delete" as a universal strong consensus protocol.

## 2. Multi-Region Cache

Revisit this when regions need to share cached data or invalidations need to propagate across regions within a fixed time limit.

A multi-region design must address placement, replication lag, invalidation order, partitions and data residency. The single-region design cannot promise a globally consistent view.

## 3. Write-Behind and persistent memory KV

Restart conditions: The system must first confirm the cache write and then write asynchronously to the business storage, or the confirmed write must not be lost after a machine failure.

This upgrades the Cache from a derived replica to a temporary or permanent Source of Truth, requiring WAL, persistent Ack, recovery, reconciliation and stronger replication protocols, suitable for use as a standalone storage case.

## 4. Additional cache data structures and operations

Reopening conditions: The goal changes from learning shared cache to a true multi-tenant product.

At that time, rich data structures, scripts, Pub/Sub, cross-key capabilities, backup, upgrades, tenant quotas, accounting, RBAC, auditing, consoles and Managed Service SLA will be designed.

## 5. Membership and migration protocols

Conditions for reopening: A self-built cache cluster is required, and simple versioned routing and batch switching cannot meet the measured recovery goals.

Only then will Metadata Consensus, Lease, split-brain recovery, online copy, Dual Routing, rolling upgrades and compatibility agreements be launched.

## 6. Reopening rules

Name a new requirement, failure or measured bottleneck. Explain where the current design fails and which guarantee or capacity limit changes. Define a test that would show the extension is sufficient.
