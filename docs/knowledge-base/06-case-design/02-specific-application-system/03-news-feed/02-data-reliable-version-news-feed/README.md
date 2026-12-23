# News Feed: data durability and failover

> Keep the same APIs and queries. Protect acknowledged writes against a single primary failure before adding caches or precomputing feeds.

## Reading order

1. [Why solve data reliability first?](01-why-solve-data-reliability-first.md)
2. [Replication, Failover and Consistency](02-replication-failover-and-consistency.md)
3. [Backup, restore and recovery drills](03-backup-restore-and-drill.md)
4. [Migration and upgrade signals from 01 to 02](./04-migration-and-upgrade-signals-from-01-to-02.md)

## What carries over from version 01

- Continue to use the three fact tables User, Post, and Follow.
- All write requests go to PostgreSQL Primary.
- The home page is still executing Follow JOIN Post in the database.
- No changes to `POST /posts`, `DELETE /posts/{id}`, Follow API and `GET /feed`.

## What this version adds

- A synchronous standby ready for promotion;
- WAL persistence, archiving and point-in-time recovery;
- Automatic backup, off-site backup copy and regular recovery drills;
- Clear RPO, RTO, write confirmation and failover rules.

## Design summary

The API still accesses a logical database endpoint; the Primary returns success after submitting and meeting the Replication Acknowledgement Policy, and the Standby is used for Failover instead of accepting ordinary feed queries.

[Return to evolution route](../README.md)
