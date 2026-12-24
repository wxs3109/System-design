# Object Storage: Progressive design

For each change, explain:

> Pressure or failure → Why the current solution fails → Minimum new mechanism → Guarantee obtained → Cost and boundary

Use one region and address objects by their full keys. Versions are immutable. Application metadata, CDN caching and cross-region recovery are separate concerns.

## 1. An object is a committed version

The minimum operation is:

```text
PUT(bucket, key, bytes, requestId, condition?)
GET(bucket, key, range?)
HEAD(bucket, key)
DELETE(bucket, key, condition?)
LIST(bucket, prefix, continuationToken?)
```

- Each PUT creates an immutable Version; overwriting with the same name only changes the Current Version.
- GET reads the Current Version; Version ID is used to identify content and conditional operations. The core does not commit to user-readable retention periods for historical Versions.
- DELETE publishes a tombstone so that normal GET no longer returns the old Version.
- PUT Timeout means the result is unknown; retry with the same `requestId` within the deduplication window to converge.
- Conditional write compares Current Version / ETag and rejects on conflict instead of silent Last-write-wins.
- A page of LIST has a clear sequence and continuation token, but cross-page global Snapshot is not provided by default.

The primary invariant is: only the committed manifest in the authoritative Metadata defines a visible Object Version; scattered Chunks themselves do not constitute an Object.

## 2. A single-node object server

### Pressure

The caller needs to save bytes by Key much larger than a normal database row and perform a whole object or Range Read.

### Minimal mechanism

```mermaid
flowchart LR
    Client --> Server["Object Server"]
    Server --> Meta[("Metadata")]
    Server --> Disk[("Object Bytes")]
```

The object server validates the bucket, key and size limit, streams the bytes to disk and records `key → version + location + size + checksum`. On `GET`, it streams the bytes back from the recorded location. The application database still owns business metadata, permissions and processing status. The object store owns the namespace and content.

The object content cannot be modified in place. If only the second half is changed, a new Version is also created; this prevents readers from observing mixed bytes in the write and provides stable content identity for validation, replication, and caching.

### Why is the current solution still incorrect?

Publishing metadata first can leave a visible object pointing to a partial file after a crash. Writing data first can leave an invisible orphan. Orphans can be cleaned up, but readers must never see partial objects. The next step is to define the commit point.

## 3. Crash-safe staging and atomic manifest publication

### Pressure

A `PUT` can fail while receiving bytes, persisting them, updating metadata or sending the response. After a timeout, the caller may not know whether the server committed the write.

### Minimal mechanism

A PUT has two phases: **stage the bytes** (steps 1–3), then **publish the version** (steps 4–5).

1. Start or resume the upload using `requestId`.
2. Write immutable staging chunks and compute the end-to-end checksum.
3. Wait until every chunk satisfies the durability policy.
4. Atomically publish the manifest, update the current version and record the request outcome in the metadata store. This is the commit point.
5. Return the version ID, size and checksum.

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Object Gateway
    participant D as Data Store
    participant M as Metadata Store

    C->>G: PUT(key, bytes, requestId)
    G->>D: write immutable staging chunks
    D-->>G: durable + checksums
    G->>M: atomic publish manifest
    M-->>G: version committed
    G-->>C: version + checksum
```

Crash semantics:

| Crash location | Visible results | Recovery |
|---|---|---|
| Chunk not yet Durable | No new Version | Delete unfinished Staging |
| Chunks durable, manifest not published | No new Version | Resume with the same `requestId` or reclaim orphaned chunks |
| Manifest published, response lost | New Version visible | Same `requestId` returns the same submission result |

The `requestId` deduplication state must be in the same atomic Metadata update as the Manifest commit, otherwise retries may still result in multiple Current Versions. It must also bind Key, content Checksum / Size and condition parameters; when the same ID carries different request fingerprints, it should be rejected. Deduplication is only retained for a limited time; it cannot be automatically retried unconditionally outside the window. It can only check the Current Version and converge with the help of conditional writing or application-level unique Key.

### GET and integrity

GET first reads the Manifest and then reads the required Chunks from the Data Store. Full GET verifies Fragment, Chunk and final Object Checksum; Range GET only verifies the Fragment/Chunk within the coverage and its identity relationship with the Manifest. Unless the complete object is additionally read, it cannot claim to have verified the entire object Checksum. If it cannot be reconstructed with a good enough Fragment, it must return explicitly corrupted/unavailable and cannot silently return error bytes.

### Guarantees, costs and limitations

- Readers only see the old Version or the complete new Version, never a partial object.
- PUT Timeout keeps the result unknown, but idempotent retries can converge within the window.
- The Metadata Store becomes a critical dependency of Commits and visibility and must be replicated and prevented from accepting writes by the old Owner.
- Staging / Orphan increases temporary capacity and background cleanup.

## 4. Shard metadata and object data independently

### Pressure

Assume one billion new objects per day, averaging 1 MB each, retained for five years. For an order-of-magnitude throughput estimate, round 86,400 seconds to $10^5$ seconds per day:

$$
Q_{put,avg}=\frac{10^9}{10^5}=10{,}000/s
$$

The peak value is about 30,000 PUT/s; if the read/write ratio is 10:1, the peak GET value is about 300,000/s. Five years of logical data:

$$
D_{logical}=10^9\times1\,\text{MB}\times365\times5\approx1.825\,\text{EB}
$$

If the metadata of each Object Version is about 1 KB, the metadata in five years will be about:

$$
M_{logical}=10^9\times1\,\text{KB}\times365\times5\approx1.825\,\text{PB}
$$

Metadata is much smaller than object bytes, but it is responsible for PUT Commit, GET check, conditional update and LIST. It cannot use the same sharding and storage layout as EB-level data. The 1 MB average also masks small objects: for the same 1 PB, a 1 KB Object will generate about a trillion pieces of metadata, while a 1 GB Object will only have about a million pieces.

### Minimal mechanism

```mermaid
flowchart TB
    Client --> G["Stateless Object Gateway"]
    G --> M1["Metadata Shard 1"]
    G --> MN["Metadata Shard N"]
    G --> D1["Storage Node 1"]
    G --> DK["Storage Node K"]
    P["Placement Control Plane"] -.generation.-> G
```

- Object Identity is mapped to Metadata Logical Shard according to the normalized `tenant + bucket + key` ordered range; hotspots or extremely large Ranges can continue to be split, and the single Key version and Tombstone remain in a consistency domain.
- Chunk IDs in Manifest are independently mapped to Storage Nodes; data sharding focuses on capacity, bandwidth and Failure Domain.
- Gateway caches versioned Routing/Placement Snapshot, and Control Plane does not enter the synchronization path of each Chunk.
- LIST is merged and paged along the ordered Namespace Range; Continuation Token carries at least the last Key and routing/cursor information. Each page adheres to the declared concurrent change semantics, but multiple pages across Shard do not freeze the entire Namespace by default.
- Dynamic Range Split handles ordinary prefix hotspots in isolation from requests; a single Hot Key still has only one Metadata Owner, and the data read traffic of a single Hot Object still requires caching/CDN or controlled replication.

### Network capacity and bottlenecks

Average PUT Payload is about:

$$
BW_{put,avg}=10{,}000/s\times1\,\text{MB}=10\,\text{GB/s}
$$

If the peak GET payload is still 1 MB on average, it is about $300\,\text{GB/s}$. The network must budget for Client Data, internal redundant writes, repair, and migration separately, and cannot only calculate API Request/s.

### Guarantees, costs and limitations

- Namespace QPS / Object Count and Data Capacity / Throughput can be independently scaled horizontally.
- Manifest allows the data location to change while the Object Key remains stable.
- Cross-Metadata Shard transactions with strong Snapshot LIST are not in core contract.
- Routing, Placement, rebalancing and hotspots become new issues; the fixed number of nodes must be determined by bucketed Workload stress testing.

## 5. Replication across failure domains

### Pressure

A single disk, a single machine, a rack, or even an AZ can fail. Checksum can only find errors and cannot recover content after the only copy is lost.

### Minimal mechanism

First use the easy-to-reason three-copy baseline:

1. Placement: the Failure Domain here is the AZ. Select three Storage Nodes for each Chunk, one in each of three AZs. If one node is down, use another node in the same AZ.
2. This baseline requires that all three target replicas have been persistently written across three Failure Domains and passed Checksum before the Manifest can be released. With only three AZs, this rule alone would stop every PUT while one AZ is down. So this case defines one degraded write rule: while an AZ is declared down, write three verified copies on different nodes in the other two AZs (two in one, one in the other) and mark the Manifest as degraded. There are still three copies, and losing a second AZ still leaves at least one. When the AZ returns, Repair moves one copy back. Measure how long objects stay degraded.
3. Manifest records Placement Generation and Fragment Checksum.
4. GET reads healthy copies first; when a bad copy is found, good data is returned and queued for Repair.
5. When a failure causes redundancy to fall below the target, the Repair Worker creates and verifies a copy in a new location, and then updates the Manifest atomically.

If three copies fall on the same Failure Domain, they cannot be claimed to be resistant to failures in that domain. Failure domain constraints are part of the persistence contract, not a deployment optimization.

### Separate availability and durability

- When there are enough copies left, GET can continue; when there are not enough copies, it fails explicitly instead of returning unverified content.
- If a new PUT cannot get three verified copies even under the degraded write rule, reject it to preserve the Durability Contract.
- The 99.99% PUT target allows only about 4.3 minutes of downtime in a 30-day month. Rejecting all PUTs during a longer AZ outage would miss it, which is why the degraded write rule exists. It needs enough spare capacity in the other two AZs.
- The recovery of the confirmed object depends on whether the remaining good copies and Repair are completed before the next related failure.

### Cost and Boundary

- Three replicas are easy to read, write and repair, but about $3\times$ Raw Capacity with internal write bandwidth is very expensive at exabyte level.
- Synchronous confirmation improves durability but increases PUT Tail Latency; lowering Quorum cannot silently change the contract.
- Metadata itself must also be replicated across fault domains; if the data is intact but the Manifest is permanently lost, the object is also lost.

## 6. EB-level cost: Erasure Coding and versioned layout

### Pressure

Five years of logical data is approximately 1.825 EB. The data of the three copies alone is about 5.475 EB, not including Headroom, Staging, Repair and Metadata. The long-term capacity cost of cold/large objects becomes dominant.

### Minimal mechanism

For Chunk Groups that reach a size threshold or move from the hot tier to the capacity tier, use $(k+m)$ Erasure Coding:

$$
A_{EC}=\frac{k+m}{k}
$$

For example, the theoretical Data Amplification of $(8+4)$ is $1.5\times$, and encoding 1.825 EB of logical data requires about 2.738 EB of physical storage before overhead. When 12 fragments are placed in three AZs at a rate of 4 per AZ, losing any AZ will result in the loss of 4 fragments, leaving exactly the 8 required for reconstruction and no spare. Until the AZ returns or Repair rebuilds the lost fragments, one more lost or corrupt fragment makes that data unreadable. Repair these groups first; a larger $m$ or more Failure Domains keeps a spare at a higher cost. In reality, Padding, small object packaging, Checksum, Staging, Repair Space and Headroom will be added.

- Under common MDS encoding assumptions, any $k$ intact fragments among $k+m$ fragments can reconstruct the original content; $m$ is the upper limit of the number of tolerable fragment losses, but does not automatically represent a Failure Domain guarantee.
- Manifest record `layoutGeneration + codec + fragment locations + checksums`.
- A degraded read reconstructs missing fragments from verified survivors. Background repair builds and verifies a complete new generation, then uses CAS to switch the manifest to it only if the previous generation is still current.
- During migration, the old and new Layout can coexist, but a reader will only interpret it according to a complete Manifest Generation.

### Guarantees, costs and limitations

- EC significantly reduces long-term capacity amplification.
- Encoding, Degraded Read and Repair consume additional CPU, network and I/O; small Objects may not be suitable for direct EC due to amplification and random I/O.
- Selecting $k,m$, Stripe size and packaging format requires real media and Workload stress testing; the core only knows the formula and failure boundary.
- For details on the layout evolution of three copies to EC, see [Erasure Code and Layout Evolution](./optional/optional-erasure-coding-and-layout-evolution.md).

## 7. Checksums, scrubbing and repair budgets

### Pressure

Bit Rot, firmware bugs, software bugs, and faulty replication can lurk for a long time. If only verified on GET, all redundancy of a cold object may not be discovered to be corrupted many years later; the number of replicas alone does not justify a very low probability of loss.

### Minimal mechanism

- Client/Gateway calculates Object Checksum; each Chunk/Fragment has an independent Checksum.
- PUT verifies the transmission, encoding and placement results before submitting; GET verifies the read content before returning.
- Scrubber reads and verifies all Fragments on a provable cycle, instead of just checking Metadata.
- Repair Queue is sorted by remaining redundancy, object value and fault relevance.
- Repair writes reconstructed fragments to new locations, verifies them and uses CAS to publish the new manifest generation. Reclaim the old layout only after readers release it.
- Audit / Metrics records scan coverage, Corruption, Degraded Object, Repair Age and failures.

Repair must have a capacity budget. If the data to be repaired is $D_{repair}$ and it is hoped to be restored within $T_{target}$, the minimum effective repair throughput is:

$$
BW_{repair,min}\ge\frac{D_{repair}}{T_{target}}
$$

For example, replacing 10 PB lost in one failure domain within 7 days requires about $16.5\,\text{GB/s}$ of reconstruction output alone. Budget separately for reading surviving fragments, encoding and peak foreground traffic.

### Evidence for a durability target

A replica count alone cannot establish an annual object-loss probability. Build a model from:

- Device and failure-domain failure rates, including correlated failures.
- Redundancy layout and metadata resilience.
- Time to detect latent corruption and restore redundancy at the available repair bandwidth.

Use fault injection and recovery drills to check the assumptions. For detailed verification boundaries, see [Data integrity, repair and durability verification](./optional/optional-calibration-repair-and-durability-certification.md).

## 8. TB-level objects: Multipart, Range and Cleanup

### Pressure

When uploading a terabyte-level Object through a single connection, if the network is interrupted, it will be retransmitted from the beginning, and Gateway cannot put all the content into memory. Large object reads often only require a certain Range.

### Minimal mechanism

1. `InitiateMultipart` creates an Upload Session with a deadline.
2. Client uploads Parts independently and in parallel according to Part Number; retries with the same Session + Part Number + Checksum return the same result. If the same Part Number carries different content, it will be rejected to avoid turning retries into silent replacement.
3. Each Part persistently saves Size and Checksum and is not visible to ordinary GET when it is not completed.
4. `CompleteMultipart` verifies the ordered Part List, each Part Checksum, total size and overall Checksum, and atomically publishes a new Manifest.
5. The Complete Timeout result is still unknown; repeated Completes of the same Session and Part List return the same Version or a clear final state, and conflicting Part Lists are rejected.
6. The Staging Part of the expired Session is recycled by the GC after the safety window.
7. Range GET only reads the Chunk covering the range, but still verifies the integrity of the corresponding Fragment / Chunk.

Multipart solves transmission recovery and parallel throughput without changing the atomic visible unit of the Object: ordinary readers cannot see the Part, nor will they see the "half-completed" Object.

## 9. Deletion and GC: Invisible does not mean erased

### Pressure

Deleting the Fragment directly may cause a race condition with the Manifest, Repair or old Version being read; and only writing the Tombstone will cause the physical space to grow infinitely.

### Minimal mechanism

- DELETE publishes Tombstone with a single Key conditional update, immediately changing the logical results of ordinary GET / LIST.
- Current / Retained Manifest, Upload Session, Repair, and Reader holding bounded Generation Pin / Read Lease determine when a Fragment is no longer reachable.
- GC only processes fragments that exceed the safe window and have no Manifest/Session/Repair references.
- Reader fixes a manifest generation within a bounded deadline and holds a Pin/Read Lease; layout switching or deletion will not allow it to read two generations of fragments.
- If the physical recovery fails, you can try again, but you cannot reverse the Tombstone to disappear.

Tombstone, recovery window end, all replica wipes, and external Cache / Replica purges are different completion points. The core only designs the first two types of states within a single Region Storage; complete compliance deletion enters the [Parking Lot](PARKING-LOT.md).

## 10. Final architecture and responsibilities

```mermaid
flowchart TB
    Client --> G["Object Gateways"]
    G --> M["Replicated Metadata Shards"]
    G --> D["Storage Node Fleet"]
    P["Placement Control Plane"] -.versioned layout.-> G
    M --> R["Scrub / Repair / GC"]
    R --> D
```

| Mechanism | Pressure addressed | What is not responsible for |
|---|---|---|
| Immutable Chunk + Manifest | Crashes and partial objects | Cross-Object Transactions |
| Request ID + Conditional PUT | Timeout retry and concurrency coverage | Permanent Exactly-once |
| Metadata / Data Sharding | Object Count, EB and Bandwidth | Single Hot Object Delivery |
| Replication | Node/AZ Failure | Automatically Prove Yearly Durability |
| Erasure Coding | Exabytes of Redundancy Cost | Free Degraded Read/Repair |
| Checksum + Scrub + Repair | Silent damage and latent failures | Correcting wrong content that a software bug committed as authoritative |
| Multipart + Atomic Complete | Large object transfer failure | Part-level business visibility |
| Tombstone + Safe GC | Tombstone and physical recycling race | Global cache and compliance erasure |

## 11. Verify and stop

Minimal validation only covers core promises:

- PUT crashes at every non-atomic step, the reader only sees the old Version or the complete new Version; same as `requestId` converges.
- Concurrency condition PUT is not silently overridden; normal GET / LIST after DELETE respects Tombstone.
- During Metadata / Data Shard expansion, Manifest does not point to hybrid Layout Generation.
- Under Node, Disk and single AZ failures, it is confirmed that Version can be recovered by the declared redundancy; if insufficient, it will fail explicitly.
- After injecting Bit Rot, Read / Scrub can discover it, and Repair can generate, verify and safely switch new fragments.
- When the foreground peak and Failure Domain repair coexist, the Repair Backlog does not cross the target Window.
- When Multipart Part is lost, duplicated, out of order, and Complete response is lost, no partially visible Object will be generated.
- When GC is concurrent with long GET, Repair, and Layout Migration, fragments that are still referenced will not be deleted.

Minimum indicators include PUT / GET / HEAD / LIST results and delays, object size distribution, logical / physical bytes, Metadata QPS, Data / Replication / Repair bandwidth, Checksum Failure, Degraded Object, Scrub Coverage Age, Repair Backlog / Age, Staging / Orphan Bytes, each Failure Domain Capacity and hotspot Key.

After completing [Review and Exercise](02-object-storage-review-and-practice.md), you can explain Commit, sharding, redundancy, Repair, Multipart and GC in a closed-book manner. Optional: [Data integrity, repair and durability verification](optional/optional-calibration-repair-and-durability-certification.md) and [Erasure coding and layout evolution](optional/optional-erasure-coding-and-layout-evolution.md). See the [Parking Lot](PARKING-LOT.md) for when to extend the design.
