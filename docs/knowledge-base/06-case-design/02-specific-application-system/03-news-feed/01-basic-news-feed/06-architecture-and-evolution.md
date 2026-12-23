# Basic feed architecture and its limits

## Basic implementation diagram

```mermaid
flowchart LR
    C["Client"] --> A["Stateless feed API"]
    A -->|Post or follow| D[(Relational database)]
    A -->|Join follows and posts| D
```

[Editable Draw.io source](assets/news-feed-architecture.drawio)

The first version can start with the following components:

- The client calls the News Feed API.
- Stateless API instances handle post, follow, and homepage requests.
- Relational database holds User, Post and Follow.
- A single relational database simultaneously holds facts and performs homepage queries.

## Why was the first version designed like this?

- The relationship between functions and data is clear.
- Single database transactions are easily guaranteed to be correct.
- Short write path, no message queue and no derived feed.
- At around hundreds of peak QPS, there is no need to introduce complex distributed components from the beginning.

## First version bottleneck

The homepage must connect Follow and Post every time. As the number of user followers and posts grows:

- A single query needs to process more authors and posts.
- Popular users will amplify the reading pressure.
- After Post is sharded, it is difficult to continue executing cross-shard JOIN.
- Celebrity Account makes the candidate set of Fan-out on Read too large.

## Why durability comes before read scaling

Don’t jump directly from a single repository to cached or asynchronous feeds. The next version will keep the data model, write path and JOIN when reading unchanged, and only add:

1. Synchronous standby and Primary Failover;
2. WAL archiving, backup and point-in-time recovery;
3. RPO, RTO and recovery drills;
4. Idempotent retry when the commit outcome is uncertain.

After data security standards were met, Read Replica and Redis were added in the third version; asynchronous indexing, FeedItem, hybrid distribution, sharding and recovery platforms were added step by step.

[Next: News Feed: data durability and failover](../02-data-reliable-version-news-feed/README.md)

[View the complete evolution route](../README.md)

[Back to the version guide](README.md)
