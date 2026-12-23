# Designing a video streaming service

## Case portrait

| Dimensions | Focus |
|---|---|
| Primary Archetype | Large-object Media Pipeline |
| Core Invariants | The original video that has been uploaded must be recoverable; access rights and deletion must eventually cover all playback paths |
| Quality attribute priority | Playback Availability → QoE → Cost Efficiency |
| Traffic / Data Shape | Large Object Upload, Asynchronous Computation Pipeline, Global Read and Extremely High Egress |
| Failure strategy | Retry if transcoding fails; bit rate can be downgraded during playback; Control Plane and Media Data Plane are isolated |
| Security Boundaries | Copyright, Content Moderation, Private Video Authorization, Signed URL and Upload Abuse |
| Key Patterns | Direct Upload, Object Storage, Queue, Scheduler, Transcoding DAG, CDN, Adaptive Bitrate |

## Video streaming architecture

![Video Streaming System high-level architecture](assets/video-streaming-architecture.svg)

The figure distinguishes the online control plane, media data plane, asynchronous transcoding pipeline, object storage and global CDN playback path.

[Editable Draw.io source](assets/video-streaming-architecture.drawio)

## Functional boundaries
- The basic version completes video uploading, transcoding, publishing, playback and deletion.
- Search, comments, interaction, recommendations and full copyright identification are included as subsequent extensions, retaining only necessary interface boundaries.

## Service targets and sizing assumptions

- Designed with 1,000,000 completed uploads per day and an average original file size of 500 MB (approximately 500 TB/day); the peak playback rate is 5,000,000 concurrent sessions, and the media bytes are mainly borne by the CDN.
- Supports resumable upload of up to 50 GB; the RPO of the original video is close to 0 after the upload is confirmed.
- Popular content playback availability is 99.99%; first frame P95 < 2 seconds, Rebuffer Ratio < 1% under normal network.
- 95% of 10-minute videos produce a playable base bitrate within 15 minutes; failed tasks can be safely retried.
- Private video rights revocation and forced deletion cover API, Origin and CDN within 5 minutes; ordinary deletion can asynchronously recycle objects.

## End-to-end request flow

1. The creator requests an upload session. Record the owner, visibility, size limit and expected parts. Scope upload URLs to the object, operation and expiry.
2. Upload parts directly to staging storage. Part numbers and checksums let the client retry missing parts without sending video bytes through the gateway.
3. On completion, verify the manifest, size and checksum. Finalize the immutable original, then commit its metadata and a `VideoUploaded` outbox event before acknowledging the upload.
4. Schedule inspection, policy checks, transcoding, packaging and thumbnails. Use deterministic output keys per version and rendition so retries do not duplicate assets.
5. Package the renditions as segments and a manifest. Publish a playback version atomically only when its minimum playable set is complete and approved.
6. Authorize the viewer against the ACL, region and content status. Issue a short-lived playback grant covering the manifest and segments. Deliver bytes through the CDN.
7. The player selects a bitrate using throughput, buffer and device capabilities. Report playback quality asynchronously; analytics must not delay playback.
8. On deletion or revocation, deny new grants, invalidate cached access and bound existing grants by the removal deadline. Reclaim media asynchronously and reconcile incomplete cleanup.

## Core topics
- Multipart upload sessions, checksums, resumable transfers, completion checks and cleanup of abandoned parts.
- Original object durability, the transaction boundary between metadata and object storage, and replayable upload events from an outbox.
- Transcode DAG, Task Lease, Deterministic Output, Priority, Retry, DLQ and Poison Media.
- Codec/Resolution Ladder, HLS/DASH, Manifest, Segment, Thumbnail and Release.
- CDN, Origin Shield, Cache Key, Signed URL, Range Request and Adaptive Bitrate.
- Viral Hotspot, Cache Warming, multi-region Origin, Egress, play count and QoE Telemetry.
- Copyright / Policy Scan, Private Video ACL, Takedown, Tombstone, CDN Purge and Proof of Takedown.

## Essential data and ownership

| Data | Roles | Consistency Focus |
|---|---|---|
| Video Metadata | Owner, visibility, lifecycle and current Playback Version | Strong authorization check; state transitions are auditable and cannot point to unfinished versions |
| Upload Session / Part Manifest | The progress of a resumable upload | Part Number idempotent, Checksum, TTL; Complete can only confirm the logical object once |
| Raw Object | Immutable authoritative media input | High durability after upload confirmation; subsequent assets can be regenerated from it |
| Processing DAG / Task | Media processing dependencies and execution status | Lease, Attempt, deterministic Output Key, safe Retry |
| Rendition / Segment / Manifest | Playable Derived Asset | With Codec and version; published as a whole set to prevent Viewer from seeing half-finished products |
| Playback Policy/Session | ACL, region, age restriction and short-term access capability | No new Token will be issued after the authority is revoked; Token has limited resources and expiration time |
| QoE / View Event | Experience, popularity and count input | At-least-once, deduplication; cannot block the core playback path |
| Deletion Tombstone | Authoritative intent for decommissioning and physical cleanup | Covers all derived assets, CDN copies and the backup lifecycle; retains audit results |

## Key trade-offs

- Direct uploads save application bandwidth. Scope each signed URL, verify the completed object and clean up abandoned sessions.
- More codecs and bitrates improve device coverage but increase compute, storage and cache fragmentation. Defer rarely used renditions until demand justifies them.
- Smaller Segment shortens the first frame and bitrate switching time, but increases Request QPS, Manifest size and CDN overhead; larger Segment has higher throughput but slower switching.
- Generating all Renditions first and then publishing them ensures a complete experience, but prolongs Time-to-play; publishing the lowest available set first enables faster playback, and requires Playback Version to prevent mixed assets from being read.
- Long CDN TTL and Signed URL improve Cache Hit Ratio and availability, but extend the revocation window; private or high-risk content requires short Token, versioned Cache Key and active Purge.
- Copying all Raw / Rendition across Regions improves recovery capabilities, but brings huge storage and egress costs; non-rebuildable Raw Objects, rebuildable Renditions, and edge copies placed according to hotness should be distinguished.

## Interview questions

- How to weigh the first frame delay, freezing rate, image quality and cost?
- How to avoid losing the "Complete" video when the Metadata has marked the upload as complete but the last Part of the Raw Object is unreadable?
- How to prevent duplicate or mixed versions of Segments from being published when the same Transcode Task is executed twice?
- When a video suddenly becomes popular and breaks down a single Origin, how do Cache, Origin Shield and throttling work together?
- If a private playback URL leaks, how do you enforce the revocation deadline on manifests and segments?
- When the transcoding backlog increases tenfold, which tasks take priority, and what degradation status do Viewers and Creators see respectively?

## Design exercises in order

1. Video Metadata, Upload Session, Direct Upload, Complete Protocol and Raw Durability;
2. Event, Workflow DAG, Transcode Worker, Idempotency and Backpressure;
3. Rendition, Packaging, Manifest, Playback Version and release state machine;
4. Playback Authorization, CDN, Origin Shield, ABR, QoE and Viral Hotspot;
5. Copyright, Moderation, Deletion, Cost, Multi-region and Disaster Recovery.
