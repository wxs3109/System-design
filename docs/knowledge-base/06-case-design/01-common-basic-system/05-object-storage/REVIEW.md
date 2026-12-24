# Object Storage: design review

## Pressure and response

| Pressure | Mechanism and limit |
|---|---|
| A PUT crashes midway | Stage immutable chunks and atomically publish the manifest with the request outcome. Unpublished bytes need cleanup. |
| Metadata traffic exceeds one machine | Shard metadata by object identity. Listing across shards needs a separate plan. |
| Byte capacity exceeds one machine | Place chunks independently of metadata. Track placement in a versioned layout. |
| A disk, node or zone fails | Require durable copies across failure domains before publication. While one AZ is down, a declared degraded rule writes three copies in the other two AZs. Reject a write if its durability threshold cannot be met. |
| Replicating cold objects costs too much | Use erasure coding where space savings justify reconstruction and repair traffic. |
| A cold fragment silently degrades | Scrub checksums and repair from verified fragments before further failures exhaust redundancy. |
| An upload disconnects midway | Retry individual parts and publish only on successful completion. Expire abandoned sessions. |
| DELETE races with GET or repair | Publish a tombstone and defer reclamation until no reader, manifest or repair can still reference the bytes. |

## Test the guarantee

Lose the response immediately after publishing a manifest. Retrying the same request ID and payload within the deduplication window should return the committed version, not create another version.

## Further practice

- [Case assumptions](README.md)
- [Design walkthrough](01-object-storage-progressive-design-mainline.md)
- [Review and practice](02-object-storage-review-and-practice.md)
- [Data integrity, repair and durability verification](optional/optional-calibration-repair-and-durability-certification.md)
- [Erasure coding and layout evolution](optional/optional-erasure-coding-and-layout-evolution.md)
- [When to extend the design](PARKING-LOT.md)
