# Why precompute home feeds?

## Fundamental limitations of version 3

Read replicas and Redis increase available resources, but do not reduce the calculation required for a feed cache miss:

```mermaid
flowchart LR
  n0["Following(Bob)"]
  n1["Find each author’s Post"]
  n2["Merge sort"]
  n3["Return 20 items"]
  n0 --> n1 --> n2 --> n3
```

Every time Bob refreshes, the system repeatedly calculates "which posts belong to Bob's homepage".

## Move calculations after writing

After Alice posts, the system already knows which followers this Post may belong to. You can write in advance in the background:

```text
FeedItem(Bob, post-123)
FeedItem(Carol, post-123)
FeedItem(Dave, post-123)
```

Bob can now fetch candidates from one FeedItem partition. Post hydration and visibility checks still happen on read.

## Read and write trade-offs

| Plan | Post | Home Page Reading |
|---|---|---|
| Third Edition: fan-out on read | Cheap | Every live JOIN and aggregation |
| Fifth Edition: fan-out on write | Write one for each follower | Single-user partition sequential reads |

Feeds typically read more than they write, so more background writes are traded for a shorter, more stable synchronous read path.

## Why distribute asynchronously?

Alice's post request cannot be made to wait for all followers to finish writing:

- The response time will increase with the number of followers;
- A follower partition failure will slow down posting;
- After the request times out, it is difficult to determine who has written.

So the synchronization boundary continues to use 04 verified Post + Outbox; 05 only adds downstream FeedItem tasks.

[Back to the version guide](README.md)
