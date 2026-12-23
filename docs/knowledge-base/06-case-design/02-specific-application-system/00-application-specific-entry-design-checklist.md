# Application-specific entry design checklist

Choose an entry point by traffic type. Keep control requests on the API gateway and give bulk transfers, persistent connections and high-rate event streams their own paths where needed. Each path still needs a policy for identity, limits and retries.

For general principles, see [API Gateway Case](../01-common-basic-system/02-api-gateway/README.md).

## Entry selection for each case

| Application | Standard gateway | Dedicated traffic path | Entry policy |
|---|---|---|---|
| URL Shortener | Create and manage links | Edge or redirect service | Separate redirect and management rate limits |
| Pastebin | Create, authorize and read metadata | Direct object transfer for large pastes | Limit anonymous creation and verify visibility |
| News Feed | Post, follow, unfollow and read | Upload media to object storage; download through CDN | Forward idempotency keys and enforce media permissions |
| Chat | Login and history | WebSocket connection gateway | Renew credentials and drain connections |
| Video Streaming | Metadata, upload sessions and playback grants | Direct uploads and CDN playback | Scope upload URLs and check playback rights |
| Maps and Navigation | Search and routes | Tile CDN and location ingestion | Budget by route cost and limit location retention |
| File Sync | Metadata, directory and sharing | Direct block transfers | Restrict signed URLs by object, operation and lifetime |
| Ticket Booking | Search, holds, orders and cancellations | Waiting room for hot sales | Admit at inventory capacity; do not blindly retry holds |
| Payment Processing | Payment intents, confirmation and refunds | Signed provider callbacks and secure settlement channel | Authenticate callbacks, deduplicate and audit outcomes |
| Ride Dispatch | Ride requests, acceptance and trips | Location ingestion stream | Separate location quotas from assignment writes |
| Search and Autocomplete | Query, filter and manage indexes | Bulk indexing pipeline | Enforce permissions and report partial results |
| Collaborative Editor | Document metadata, sharing and history | Connection gateway for operations | Deduplicate edits and propagate revocations |
| Ads and Clickstream Analytics | Schemas and reports | Event ingestion endpoint | Apply producer quotas, consent and privacy controls |
| E-commerce Orders | Catalog, cart, checkout and returns | Waiting room and payment callback endpoint | Deduplicate checkout and fail closed on uncertain inventory |
| Recommendations | Recommendations and preferences | Feedback event ingestion | Bound latency, enforce consent and deduplicate events |
| [Proximity Service](16-proximity-service/README.md) | Nearby search and place details | Dedicated location stream for moving objects | Bound radius and page size, rate-limit queries and expire stale locations |
| [Leaderboard](17-leaderboard/README.md) | Top-K, player rank and neighbors | Authenticated game-server score ingestion and change stream | Reject client scores, deduplicate by event ID and cache hot reads within the freshness budget |

## Seven questions to answer for each specific case

1. Who is the external caller: an anonymous user, a logged-in user, a partner, or a device?
2. Which APIs require authentication, and where do services enforce resource authorization?
3. Is Rate Limiting performed by IP, User, Tenant, Route or globally?
4. Which requests are safe to retry, and which ones must rely on the Idempotency Key?
5. Which large files, static content, long connections or high-frequency data should take dedicated paths?
6. What can still be served safely if the gateway, authentication, rate limiter or target service fails?
7. What audit fields need to be recorded, and what sensitive data must not be entered into the log?

It is not necessary to expand the internal components of the Gateway in the application architecture diagram, just indicate the entrance, key policies and Direct Data Path.
