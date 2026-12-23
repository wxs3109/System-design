# Rich media and public interactions: feature scope

## Feature decisions

The scope below describes this design exercise, not the feature set of any particular product. “Implemented” means covered by the design. An external dependency owns its own data and service contract.

| Area | Capability | Decision |
|---|---|---|
| Publishing | Short text, images, GIFs, video, polls, mentions and tags | Implemented |
| Publishing | Long-form articles and post editing | Deferred |
| Conversations | Replies, threads and reply permissions | Implemented |
| Distribution | Reposts and quote posts | Implemented |
| Interactions | Likes, private bookmarks, views and counts | Implemented |
| Feed | Reverse chronological Following feed | Implemented |
| Feed | Personalized recommendations | Deferred |
| Discovery | Emit indexing events | Implemented |
| Discovery | Search, trends and exploration | External dependency |
| Communities | Communities and lists | Deferred |
| Live media | Live audio and video | Not supported |
| Private communication | Direct messages, group chat and calls | Not supported |
| Safety | Protected accounts, blocking, muting, reporting and sensitive media filtering | Implemented |
| Context | Collaborative review notes | Deferred |
| Creators | Subscriptions, payouts and analytics | Deferred |
| Advertising | Campaigns and business tools | Deferred |
| Accounts | Subscription and verification checks | External dependency |
| AI | Assistant | Not supported |

## Why combine media and public interactions?

Images, videos, replies, retweets, and quotes all revolve around the same public Post and will change directly:

- Post data model;
- Posting API;
- Feed Hydration;
- Storage and CDN costs;
- Moderation, deletion and visibility;
- Notification and interaction counts.

They are suitable for discussion in one edition. DMs, Spaces, recommendations, and ads have completely different access patterns and reliability goals and should be separated.

## User stories

- Alice publishes four images with alt text or uploads a video for adaptive playback.
- Bob replies and adds posts to a thread. Carol reposts; Dave adds commentary in a quote post.
- Eve likes, bookmarks or votes on a post.
- Readers see media, counts and conversation context in the feed. Removing access must also limit how long cached media remains available.

## Success Criteria

1. Media upload failure will not produce a corrupted public post.
2. Slow video processing will not block ordinary text posting.
3. The Feed service does not proxy large file byte streams.
4. Repeating events will not increment the count or send notifications repeatedly.
5. Deletions and permission changes can quickly make Posts and media invisible.

[Back to the version guide](README.md)
