# News Feed: rich media and public interactions

> Build on the recovery guarantees of version 08. Add images, GIFs, videos, replies, reposts, quotes, likes, private bookmarks, polls and interaction counts.

## Reading order

1. [Rich media and public interactions: feature scope](./01-modern-x-functional-map-and-scope-of-this-edition.md)
2. [Media requirements, capacity and service objectives](02-demand-capacity-and-slo.md)
3. [Modeling posts, media and interactions](03-post-type-and-interactive-data-model.md)
4. [Media upload and delivery](04-general-media-upload-process.md)
5. [Image processing and delivery](05-image-processing-and-delivery.md)
6. [Video transcoding and playback](06-video-transcoding-and-playback.md)
7. [Replies, threads, reposts and quotes](07-replies-threads-forwards-and-quotes.md)
8. [Feed assembly, notifications and counters](08-feed-assembly-notification-and-counting.md)
9. [Visibility, moderation and deletion](09-visibility-moderation-and-deletion.md)
10. [Media and interaction services, workers and stores](10-list-of-roles-components-and-data.md)
11. [Reliability, cost and subsequent evolution](./11-reliability-cost-and-subsequent-evolution.md)
12. [Function and data migration from 08 to 09](./12-function-and-data-migration-from-08-to-09.md)

## Core design of this version

- Post Store only saves text, relationships, and Media IDs, not image or video binaries.
- Clients use Upload Session and pre-signed URLs to directly upload media to object storage.
- Pictures are asynchronously generated thumbnails and modern formats; videos are asynchronously transcoded into multi-bitrate slices.
- The CDN is responsible for media download traffic, and the application server only performs authentication, metadata and playback authorization.
- FeedItems retain candidate IDs, follow intervals and ordering metadata. Fetch media separately in batches.
- Replies and quotes are Posts; Repost, Like, and Bookmark are the relationships between users and Posts.
- All public interactions generate events that asynchronously drive counting, notifications, search indexing and feed distribution.

## Boundary with 01–08

01–08 only extends the same minimal set of features, explicitly without Like. 09 is the new feature version: Like Store, Interaction API, interaction count and notifications all start from here, the initial state is empty, and no historical Likes are faked.

## What this version deliberately excludes

- For You recommendation ranking model;
- Full text search, explore and trend calculation;
- Private messages, group chats and audio and video calls;
- Spaces and live streaming;
- Communities, Lists;
- Community Notes;
- Advertising, subscriptions, revenue sharing and payments;
- Premium rights and account authentication system.

See the [feature decisions](01-modern-x-functional-map-and-scope-of-this-edition.md#feature-decisions) for the boundary between implemented and deferred features.

[Return to News Feed evolution path](../README.md)
