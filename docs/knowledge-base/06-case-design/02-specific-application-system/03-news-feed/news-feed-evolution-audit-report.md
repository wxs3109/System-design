# News Feed: reviewing an architecture migration

## What changes and what stays fixed?

[Versions 01–08](00-0108-evolution-contract.md) serve the same chronological feed. A like is a new product fact, not a performance optimization. [Version 09](09-rich-media-and-interactive-version-news-feed/README.md) starts recording likes without inventing historical interactions.

## Why separate indexing from cutover?

A missing post after a read-path change might mean an event was lost, an index was incomplete or the merge logic was wrong. Build indexes in shadow mode first. Compare them with the authoritative query at a common watermark before switching readers. That isolates pipeline defects from feed assembly defects.

## Which history can be recovered?

Before version 05, unfollowing physically removes the relationship. A migration can seed an interval for each active pair using its original start time. It cannot reconstruct previously deleted intervals. Capture new changes during backfill, and compare active follows before changing the source of truth.

## Upgrade decisions

| From | Pressure | To | Mechanism |
|---|---|---|---|
| 01 | A primary failure can lose acknowledged writes | 02 | Synchronous replication, backups and failover drills |
| 02 | Feed queries compete with writes | 03 | Read replicas and caching with bounded fallback |
| 03 | Cache misses repeat expensive joins | 04 | Outbox events and shadow validation of derived indexes |
| 04 | Reads still compute every feed on demand | 05 | Backfill FeedItems and move readers gradually |
| 05 | A popular author overwhelms distribution workers | 06 | Choose WRITE or READ per post |
| 06 | One cluster approaches its safe capacity | 07 | Shard by access pattern and migrate buckets online |
| 07 | Missing writes can go undetected | 08 | Reconciliation, replay and disaster recovery drills |
| 08 | The product needs media and interactions | 09 | Add new authoritative records and processing pipelines |

## Migration review checklist

- What does an acknowledged write guarantee? How does a client resolve a timeout?
- Which store owns each fact? What can a replica recover, and what requires a backup?
- Which historical values can be derived, and which are permanently missing?
- Where does the snapshot end and change replay begin? How are duplicate deliveries handled?
- Does shadow validation compare the same logical point in time? Can reconciliation find work never scheduled?
- Can the old read path handle rollback traffic? Which writer remains authoritative during rollback?
- Has a restore drill measured actual data loss and recovery time against the RPO and RTO?

[News Feed evolution path](README.md)
