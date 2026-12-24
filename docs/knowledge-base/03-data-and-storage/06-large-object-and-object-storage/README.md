# Large objects and object storage

Images, videos, archives and model files have different access patterns from ordinary database rows. Store queryable metadata in a database and transfer large byte streams through object storage when their bandwidth, retention or scaling requirements differ.

## When a database blob makes sense

Small, infrequent objects can be simpler to store as binary fields when their bytes must commit atomically with a business row. For a video platform, large streams would also consume database I/O, replication and backup capacity. Direct uploads and byte-range downloads can keep that traffic off application servers.

## Metadata and content

| Location | Contents | Typical operations |
|---|---|---|
| Metadata database | Owner, status, visibility, key, size, type, checksum and version | Lookup by ID, list by owner, check permissions |
| Object storage | Source bytes, renditions, thumbnails and segments | Upload, fetch, read a range or delete a version |

Persist the object key and version, not a temporary upload or playback URL.

```text
MediaAsset
  asset_id
  owner_id
  object_key
  content_type
  size_bytes
  checksum
  state          // PENDING, READY, DELETING, DELETED
  object_version
  created_at
```

The metadata determines ownership and permitted use. Knowing a storage key does not grant permission to read the bytes.

## Object storage capabilities to verify

| Capability | Design question |
|---|---|
| Key access | Can the caller retrieve the intended object version by key? |
| Capacity and throughput | What are the request, bandwidth and size limits? |
| Range reads | Can playback or a resumed download fetch only the bytes needed? |
| Tags | Which attributes can be queried without a separate database? |
| Versioning | How are older versions retained, billed and deleted? |
| Lifecycle | How long does an archived object take to restore? |
| Integrity | Which checksum covers the bytes? Do not assume an ETag is a content checksum. |
| Signed URLs | Who authorizes issuance, what access is granted, when does it expire, and can access be revoked early? If so, how? |

Also verify read, overwrite, listing and cross-region recovery behavior for the chosen configuration.

## Immutable object versions

Write new content under a new key or version. Verify it, then conditionally switch the metadata reference. This keeps workers on a known input, avoids reusing stale cache entries when the version is part of the cache key, and permits rollback while the old bytes are retained.

For example:

```text
tenant/42/assets/9f3a/source/v1
tenant/42/assets/9f3a/hls/720p/build-17/segment-00042.ts
```

A tenant prefix helps organize objects but does not enforce access control. Check ownership and permissions against authoritative metadata.

## Upload completion versus publication

An object upload and a database commit are usually separate operations. Model their boundary explicitly:

1. Create `PENDING` metadata and allocate a key for this upload.
2. Upload the bytes and capture the exact version.
3. Verify existence, size and checksum. For a playable asset, also verify the required renditions and manifest.
4. Change `PENDING` to `READY` only if the metadata still refers to the expected version and publication is allowed.
5. Serve only authorized requests for `READY` assets. A repeated completion request for the same version must not publish twice.

A successful upload followed by a failed metadata update can leave unreferenced bytes. An incomplete upload can leave metadata without a usable object. Reconcile pending records and objects, retry recoverable work, and clean up only after checking for active uploads and live references. See [long-running task execution](../../05-general-design-patterns/04-long-running-task-submission-and-execution/README.md).

## Syncing large files: blocks, manifests and a change log

An architect edits one 38 MB building model on an office PC and on a site laptop. Sending the whole file after every small edit wastes bandwidth, and a dropped connection starts the upload again. The laptop must also learn that something changed, even after a day without a network.

### Blocks and a manifest

Cut the file into blocks of a fixed size, here 8 MB. Name each block by a hash of its content (for example SHA-256), so the same bytes always have the same name. The 38 MB file has four full blocks and one of 6 MB.

A file version is then a **manifest**: the ordered list of its block hashes.

```text
model.bin, version 3 = [h1, h2, h3, h4, h5]
model.bin, version 4 = [h1, h2, h9, h4, h5]   // one edit inside the third block
```

Blocks are never changed, only added. Version 4 shares four blocks with version 3, so keeping old versions is cheap. The bytes live in object storage; the manifests, versions and owners live in the metadata database.

### Upload only what is missing

1. The PC sends the new manifest and asks which blocks the server lacks. Answer: `h9`.
2. It uploads `h9` directly to object storage. The server checks that the bytes match the hash.
3. It commits the manifest with the version it started from: "make this the next version if the current version is still 3".

The upload is 8 MB instead of 38 MB. After a lost connection, the PC asks step 1 again and sends only the blocks still missing. Until step 3 commits, every other device keeps seeing version 3. A manifest may be committed only when all its blocks are present.

Count a block as present only if this account already owns it or has just uploaded it. Otherwise, knowing a hash would be enough to get someone else's content.

Fixed-size blocks have one weakness: inserting bytes near the start shifts everything after them, so nearly all later blocks change.

### A change log lets a device catch up

Comparing full file lists is slow and does not clearly show deletions. Instead, give each account (or shared folder) a log of changes with an increasing position. Write the log entry in the same transaction as the new version. That transaction also locks and increases the account's position counter, so entry 43 can never become visible before entry 42.

| Position | Change |
|---|---|
| 41 | `model.bin` → version 3 |
| 42 | `notes.txt` deleted |
| 43 | `model.bin` → version 4 |

The laptop saved position 41 before it went offline. It now asks for "everything after 41", receives 42 and 43, applies them in order, and only then saves 43. If it crashes halfway, it asks again from 41, so applying an entry twice must be harmless.

A message such as "something changed" over an open connection makes this fast, but it is only a hint. A device also asks from its saved position when it reconnects and from time to time, so a lost hint delays the sync but loses nothing. If old log entries were removed and the position is too old, the device reads the full list once. The list must be one consistent snapshot, returned together with the log position it matches, say 57. The device then asks for everything after 57. If it read the list first and asked for the current position afterwards, a change made in between would be lost.

### Two offline edits are a conflict

Both devices have version 3 and both edit it offline. The PC commits first and creates version 4. The laptop then commits with base version 3 and is refused, as with any [optimistic version check](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md#optimistic-locking-with-versions-and-etags).

The service cannot merge an arbitrary file. Do not pick a winner by device time either: clocks can be wrong, and one person's work would vanish silently. Save the laptop's edit as a second, clearly named file, and let the user decide.

### Deleting blocks safely

Several versions and files can use the same block, so deleting a file does not mean its blocks can go. Remove a block only when no kept version refers to it and no upload in progress needs it. A waiting period helps, and the commit must check again that its blocks still exist.

### When not to use this

For small files, or files that are written once and never edited, upload the whole object. Blocks, manifests and a log pay off when files are large, change a little at a time, and live on several devices.

## Lifecycle and deletion

Define retention periods for originals, derivatives, temporary parts and old versions. Specify which objects may be archived, how quickly they must be restored and when abandoned uploads can be collected.

Move an asset to `DELETING` to stop new publication and deny new access. Address already issued URLs and cached copies according to the revocation deadline. Track deletion of versions, derived files and cached copies. Mark `DELETED` when the defined cleanup checks pass, recording any legal holds or backup retention separately. Logical invisibility and physical erasure are different milestones.

## Case: YouTube-style video platform

For a [video streaming platform](../../06-case-design/02-specific-application-system/05-video-streaming/), distinguish these records:

| Data | Placement | Role |
|---|---|---|
| Video ID, author, title, visibility, processing status | Metadata database | Authoritative business record |
| Original video | Object storage | Authoritative content object |
| Renditions, manifests and thumbnails | Object storage | Rebuildable outputs |
| Playback URL | Generated at runtime | Short-term access capability, not persistent identity |
| Playback events | Event log or analytical store | Analytics input independent of metadata reads |

A verified source can be ready for transcoding before the video is ready for playback. Track the two states separately.

## Related topics

- [CDN and edge delivery](../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md)
- [Object storage system design](../../06-case-design/01-common-basic-system/05-object-storage/README.md)

## Object storage checklist

- [ ] Justify where bytes and metadata live.
- [ ] Persist a stable key and version rather than a temporary URL.
- [ ] Verify the referenced version, size and checksum.
- [ ] Define upload, publication and deletion transitions.
- [ ] Detect orphan objects and dangling references.
- [ ] For edited files synced across devices, commit a manifest against its base version and keep conflicts visible.
- [ ] Set retention rules for originals, derivatives and temporary uploads.
- [ ] Enforce authorization instead of relying on unguessable keys.
