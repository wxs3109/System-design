# Optional: versioning and conflict resolution

Start with [concurrent writes and conflict policy](../01-key-value-store-the-main-line-of-progressive-design.md#7-pressure-concurrent-writes-and-partitions--versions-and-conflict-policy). This file explains how to compare versions, why vectors grow, and which alternatives exist.

## 1. Comparing Vector Clocks

A Vector Clock is a map `node → counter`. For versions $a$ and $b$:

- $a \le b$ if every counter in $a$ is ≤ the same counter in $b$ (missing = 0).
- $a < b$ ($b$ supersedes $a$) if $a \le b$ and $a \ne b$.
- If $b < a$, then $a$ supersedes $b$. Equal vectors describe the same causal history.
- Only if neither vector dominates and they are unequal are they **concurrent**. Keep both versions as siblings.

The client returns the history it observed. The coordinator adds a fresh event to that context. A blind write cannot prove which prior values it supersedes. The example assumes distinct coordinators; for concurrent writes through one coordinator, track individual events as described under [bounding vector size](optional-versioning-and-conflict-resolution.md#3-bounding-vector-size).

## 2. Worked example: shopping cart

```text
Read [] ctx {}               (client 1 and client 2 both start empty)
client 1 add book via A → {A:1}  value [book]
client 2 add pen  via B → {B:1}  value [pen]      concurrent with {A:1}
read returns siblings [book] {A:1}, [pen] {B:1}, merged context {A:1,B:1}
client merges → [book, pen], writes via A with ctx {A:1,B:1} → {A:2,B:1}
```

Under LWW the result would have been one item. Under siblings the client merged by union. Union has a known anomaly: a removed item can reappear if the removal is concurrent with an add on another branch — which is why removals need their own markers (an OR-Set CRDT) if they matter.

## 3. Bounding vector size

A vector can gain an entry for each coordinator. Dropping entries loses causal evidence: it can make an ordered pair appear concurrent or hide a real conflict. For example, discarding B from `[A:1, B:1]` makes it look dominated by `[A:2]`. Preserve full context or compact it only under a protocol that proves the discarded history is safe.

Dotted Version Vectors (used by Riak) fix a related problem: with plain client-ID or server-ID clocks, concurrent writes through the same coordinator can be mis-ordered or produce sibling explosion. They attach a "dot" identifying the exact event.

## 4. Alternatives

| Approach | Result | Cost | Fits |
|---|---|---|---|
| LWW timestamp | One value, silent loss on concurrency | Clock skew decides winners | Overwrite-only values, caches, sessions |
| Vector Clock + siblings | No silent loss | Client merge logic, sibling growth | Merge-able values (carts, sets) |
| CRDTs (G-Counter, PN-Counter, OR-Set, LWW-Map) | Automatic deterministic merge | Type-specific, metadata overhead | Counters, sets, flags |
| Consensus per key/range | Serialized writes within a range | Minority side cannot write; leader hop | CAS, uniqueness, money-like invariants |

## 5. Hybrid timestamps

LWW stores often use Hybrid Logical Clocks (physical time plus a logical counter) so that causally later writes get larger timestamps even with small skew. This reduces, but does not remove, lost updates for truly concurrent writes. See [Wall clock, monotonic clock and clock skew](../../../../02-core-concepts/10-time-ordering-and-unique-id/01-wall-clock-monotonic-clock-and-clock-skew.md).

Back to the [main line](../01-key-value-store-the-main-line-of-progressive-design.md#7-pressure-concurrent-writes-and-partitions--versions-and-conflict-policy).
