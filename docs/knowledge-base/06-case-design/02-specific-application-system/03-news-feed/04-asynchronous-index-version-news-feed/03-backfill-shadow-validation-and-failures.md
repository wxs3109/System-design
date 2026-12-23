# Index backfill, shadow validation and failure recovery

## Initial Backfill

The new index cannot only consume events after going online, otherwise historical data will be permanently lost.

1. First deploy the Outbox table and write code so that all new transactions can reliably record changes.
2. Capture a consistent snapshot and its change-stream position `T0`.
3. Retain changes after `T0` while backfilling posts and active follows.
4. After the scan, record a catch-up target for each event partition.
5. Apply retained changes in version order, including deletions.
6. Mark a partition caught up only when its applied position reaches the target, not merely `T0`.
7. Compare the row count, sampling checksum, and time bounds for each partition.

## Shadow Validation

Online `GET /feed` still returns the old JOIN result, but background sampling calculation:

- Following obtained from old query;
- Following obtained by new Following index;
- Differences between Post table and Author Timeline.

Only logs diff, does not affect response. Differences are categorized as "missing, extra, inconsistent fields, wrong order".

## Possible failure

| Failure | Result | Repair |
|---|---|---|
| Outbox Relay stops | Index delay | Monitor oldest unpublished age; consume to target Outbox offset after recovery |
| Duplicate events | Possible duplicate writes | Unique key and version check |
| Worker crashes before confirming after writing | Message redelivery | Idempotent upsert |
| Historical Backfill missing partition | Missing historical entries | Partition list, checksum, Reconciliation |
| Events out of order | Older state replaces newer state | Check monotonic entity versions, including tombstones |
| Derived index database lost | Live queries still use the join | Restore a snapshot and replay changes |

## Rollback

Live reads still use the join. Pause workers and relays if validation fails, retain pending outbox records and resume from the last verified watermark after repair.

[Back to the version guide](README.md)
