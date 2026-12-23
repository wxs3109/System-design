# Why validate indexes before switching feed reads?

## Third edition restrictions

Read replicas and Redis relieve pressure on the primary database, but cache misses still join Follow and Post at request time.

## Why can’t I switch in one step?

At least two access directions are required before adding a FeedItem:

- `Following(Bob)`: Who Bob is currently following;
- `Followers(Alice)`: Who Alice needs to distribute to when posting.

Author Timeline is also required as a derived index for accessing Posts by author. If the indexes themselves lose data or are in the wrong order, FeedItem will only amplify the error.

## Isolating index validation from live reads

```mermaid
flowchart TD
    Q["GET /feed"] --> J["Read replica join"]
    J --> R["Live response"]
    O["Post or Follow plus outbox"] --> E["Event relay"]
    E --> T["Timeline worker"]
    E --> F["Follow index worker"]
    T --> V["Compare at a common watermark"]
    F --> V
    J -. Sample .-> V
```

Only the join serves readers. Workers can rebuild the timeline and both follow indexes without changing the live response.

[Back to the version guide](README.md)
