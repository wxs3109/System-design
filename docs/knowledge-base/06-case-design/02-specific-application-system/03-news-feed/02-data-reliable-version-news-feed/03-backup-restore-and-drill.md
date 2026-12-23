# Backup, restore and recovery drills

## Why replication is not a backup

User deletions, incorrect scripts, and application bugs are replicated to all replicas. Replicas improve availability and cannot replace historical recovery points.

## Backup composition

- Periodic full/base backup;
- Continuous WAL archive;
- Save across fault domains or regions;
- Encryption, access control and retention policies;
- Immutable or protected backup copies.

## Point-in-Time Recovery

Suppose a faulty deletion commits at 10:05. Choose a recovery point before that transaction and preserve legitimate later changes:

1. Restore the most recent base backup **before** that point into an isolated recovery database;
2. Replay WAL to the target time point;
3. Verify the number and constraints of Post and Follow;
4. Choose to perform a full database Restore Cutover, or restore only the affected records;
5. Preserve incident evidence and verify the repaired data before resuming writes.

## Recovery walkthrough

Backup success metrics do not prove recoverability. The drill requires actual measurements:

- How long does it take to find the backup;
- How long does it take to download and restore;
- WAL is continuous;
- Whether the application can connect to the recovery database;
- Whether data constraints, sampling Post and Follow are correct;
- Whether the final RPO/RTO meets the standards.

[Back to the version guide](README.md)
