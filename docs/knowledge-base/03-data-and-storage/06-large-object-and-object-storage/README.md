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
- [ ] Set retention rules for originals, derivatives and temporary uploads.
- [ ] Enforce authorization instead of relying on unguessable keys.
