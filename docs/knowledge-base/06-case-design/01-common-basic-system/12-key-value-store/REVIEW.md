# Key-Value Store: case review

## Test the guarantee

A write reaches a substitute replica during a partition. A subsequent read from the normal replica set can miss it even with a nominal quorum. Test convergence after hinted handoff and repair, not just the response at write time.

## Design checks

Explain each decision and its limits:

- The contract with context, siblings and Unknown Outcome.
- Estimates showing throughput, not storage, sets the node count.
- Consistent hashing with virtual nodes, and why modulo hashing fails.
- Rack-aware preference lists, $N=3$, tunable $W$/$R$, and the explicit limits of $R+W>N$.
- Leaderless vs leader-per-range as the central trade-off.
- LWW vs Vector Clocks, tombstones, the grace period and verified repair coverage.
- Gossip, Phi Accrual detection, sloppy quorum, hinted handoff, read repair, Merkle anti-entropy.
- LSM write and read path at the level needed to explain the choice.

## Related trade-offs

- [optional: LSM storage engine](optional/optional-lsm-storage-engine.md): fsync modes, SSTable layout, Bloom sizing, compaction strategies.
- [optional: Versioning and conflict resolution](optional/optional-versioning-and-conflict-resolution.md): clock comparison, truncation, dotted version vectors, CRDTs, HLC.

## Outside the design scope

- File formats, wire protocols, client driver APIs.
- Product feature matrices of Cassandra, DynamoDB, Riak, ScyllaDB.
- Full cluster operations runbooks.

## Consistency check of numbers

- 1 B keys × 1.1 KB = 1.1 TB; × 3 × 1.5 ≈ 5 TB; ≈ 140 GB per node at 36 nodes.
- (300k + 100k) × 3 = 1.2 M replica ops/s; ÷ 50k = 24 nodes; × 1.5 for rack loss ≈ 36.
- Per node ≈ 83 M keys (1 B × 3 / 36), Bloom ≈ 100 MB at 10 bits/key.

## Self-assessment

A learner who can redo the estimates, draw the ring and quorum flows, explain the five non-guarantees of quorum and map each repair mechanism to its failure window has finished this case.

## Further practice

- [Case assumptions](README.md)
- [Design walkthrough](01-key-value-store-the-main-line-of-progressive-design.md)
- [Review and practice](02-key-value-store-review-and-practice.md)
- [LSM storage engine](optional/optional-lsm-storage-engine.md)
- [versioning and conflict resolution](optional/optional-versioning-and-conflict-resolution.md)
- [When to extend the design](PARKING-LOT.md)
