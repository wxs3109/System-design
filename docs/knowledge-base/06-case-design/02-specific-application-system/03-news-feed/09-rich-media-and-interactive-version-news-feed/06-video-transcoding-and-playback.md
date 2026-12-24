# Video transcoding and playback

## Successful processing path

An upload requires more than one compressed file. The player needs a manifest, segments, audio and a set of compatible renditions.

```mermaid
flowchart TD
    A["Uploaded"] --> B["Scan and probe"]
    B --> C["Transcode"]
    C --> D["Package"]
    D --> E["Moderate"]
    E --> F["Ready"]
```

Any processing stage can enter `RETRYING` on a transient failure. Resume the failed stage within its retry budget. A permanent error or exhausted budget leads to `FAILED`, not `READY`. Use a version check to prevent a late worker from overwriting a newer result.

## Transcoding steps

1. Probe Worker reads the container, codec, duration, resolution and frame rate.
2. Transcode Coordinator selects the rendition ladder based on the source video.
3. Independent tasks generate different resolutions and bitrates.
4. Packager cuts the output into HLS/DASH segments and generates a manifest.
5. Thumbnail Worker generates cover and preview frames.
6. Moderation Worker extracts frames and analyzes audio, text, and visual content.
7. Once all necessary products are complete, mark Media READY.

## Why use adaptive bitrate streaming

The client first requests the manifest and then selects the appropriate rendition based on the bandwidth. When the network changes, switch bitrates at aligned segment boundaries without restarting the entire video.

The example ladder should be determined based on the input and does not necessarily produce 1080p for a 360p source:

| Rendition | Typical uses |
|---|---|
| 240p / 360p | Weak network, fast start of first frame |
| 480p / 720p | Feed regular playback |
| 1080p | High quality detailed playback |

## Queue isolation

Don’t let one long video block all short videos:

- Divide into queues based on expected calculation volume or duration;
- Free and high-priority tasks can have different quotas, but share fair scheduling;
- Each rendition is retried independently;
- Coordinator summarizes the status of all subtasks.

## Playback and delivery

```mermaid
sequenceDiagram
    participant C as Player
    participant P as Playback API
    participant D as CDN
    participant O as Media origin
    C->>P: Request playback
    P-->>C: Signed manifest URL if authorized
    C->>D: Request manifest or segment
    opt Cache miss
        D->>O: Read from object storage
        O-->>D: Media bytes
    end
    D-->>C: Manifest or segment
```

Check post visibility, region, age and viewer permissions before granting playback. Protect restricted segments as well as the manifest. Enforce authorization even on cache hits.

## Failures and fallback

- High bitrate transcoding fails: publish only approved, complete lower-bitrate renditions. Retry optional outputs separately.
- Cover generation fails: use a safe default cover or extract another frame.
- CDN failure: switch to an alternate delivery path and cap origin traffic.
- The video is still PROCESSING: the Post cannot be published yet. The client shows the processing progress in the draft and publishes when Media is READY.
- Original file is damaged: Media flag FAILED, client can re-upload.

## Cost Control

- Generate a basic ladder first. For long videos with few plays, defer expensive high-bitrate renditions until demand justifies them, or omit them.
- Move rarely accessed originals to cold storage if retrieval delay meets the recovery budget.
- Track transcoding cost per minute of input and egress cost per active playback.

[Back to the version guide](README.md)
