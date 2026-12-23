# Reliability, cost and subsequent evolution

## Critical failure scenarios

| Failure | User Impact | Processing |
|---|---|---|
| Upload Session created successfully but not uploaded | No public content | TTL + orphan cleanup |
| Upload completes but the event is lost | Media remains in PROCESSING | Compare storage inventory to metadata and reissue missing work |
| A certain variation of the image failed | Some clients do not have the appropriate size | Try again independently, publishing the existing safe variant first |
| An optional video rendition fails | Reduced playback quality | Publish approved base renditions and retry the missing output separately |
| Worker repeated execution | Repeated objects or state rollback | generation + variant idempotency keys, CAS state machine |
| CDN available but Metadata Store down | New authorization failed | Public media continues CDN hit; protected media fail closed |
| Counter queue backlog | The displayed count may be stale | Preserve the interaction record and let the counter worker catch up |
| Notification redelivery | Duplicate notification | Deduplicate by event ID and aggregate within a time window |
| Delete event delay | Derived index still has candidates | Post/Policy read-time filtering, CDN permissions or purge |

## Reconciliation Task

- READY Media must have the required variants and objects.
- Reclaim unreferenced objects after their retention and upload grace periods.
- Requeue stalled PROCESSING jobs within their retry budget; mark permanent failures FAILED.
- Recalculate when the difference between Interaction fact and Counter exceeds the threshold.
- Reply Post and Conversation Index missing items are checked against each other.
- Do not issue new playback authorizations for `DELETED` or `BLOCKED` media.

## Main cost drivers

| Cost | Main means of control |
|---|---|
| Object storage | Life cycle, cold storage, orphan deletion, multi-copy strategy |
| Video transcoding | On-demand ladder, task priority, hardware encoder, avoid invalid upscale |
| CDN egress | High hit rate, suitable compression, segment size, multi-CDN negotiation |
| Feed Hydration | Batch RPC, local/request cache, avoid copying highly variable fields |
| Review | Hierarchical model, frame extraction, risk priority, manual review queue |

## Indicators that need to be monitored

- Upload success rate, part retry rate, session abandon rate;
- PROCESSING each status age and queue lag;
- Success rate of each variant of pictures/videos;
- time-to-first-playable, play the first frame, rebuffer ratio;
- CDN hit ratio, origin egress, purge delay;
- Feed hydration P95/P99 and downstream batch size;
- Counter and notification lag, duplicate events suppressed;
- Time from deletion to removal from API responses, feeds and CDN responses;
- Bytes in orphaned objects and bytes reclaimed per day.

## Where the design branches

Choose [recommendations](../../15-recommendation-system/README.md) for ranking and feedback, [search](../../11-search-and-autocomplete/README.md) for indexing and query freshness, or [chat](../../04-chat-system/README.md) for private messages and multi-device delivery. For the media path, compare this design with [video streaming](../../05-video-streaming/README.md).

[Back to the version guide](README.md)
