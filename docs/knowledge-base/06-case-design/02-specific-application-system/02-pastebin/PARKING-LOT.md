# Pastebin: Parking Lot

Not required to finish this case. Reopen only on a real trigger.

## 1. Editing and version history

Reopen when: users must edit a paste and see previous versions.

Then: a `versions` table, current-version pointer with optimistic concurrency, cache invalidation of the pointer, deletion covering every version, storage growth per edit.

## 2. Search

Reopen when: public pastes must be searchable.

Then: an asynchronously built search index as a derived view; deletion and take-down must also remove index entries within the same 5-min bound. See [Source of truth and derived view](../../../03-data-and-storage/05-source-of-truth-and-derived-view/README.md).

## 3. Large files

Reopen when: files above 1 MB are a primary use case.

Then: pre-signed multipart uploads, resumable uploads, virus scanning before the paste becomes visible, range reads.

## 4. Unlisted content on the CDN

Reopen when: unlisted pastes go viral and origin bandwidth dominates.

Then: signed short-lived CDN URLs per reader, purge guarantees, and an explicit decision about how long leaked links may stay valid.

## 5. Multi-Region

Reopen when: RTO < 1 h is not enough or global read latency misses its target.

Then: cross-Region object replication, metadata replicas, where deletes are authoritative, and how take-down reaches every Region within 5 min. See [Cell and multi-Region topology](../../../05-general-design-patterns/09-cell-and-multi-region-topology/README.md).

## 6. Reopening rules

A topic enters the main line only if a real requirement or measured bottleneck appears, it changes architecture, invariants, capacity or failure semantics, and you can state the scenario that fails without it.
