# Read scaling: architecture and request paths

## Read and write architecture

```mermaid
flowchart TD
    API["Feed API"] -->|Writes| P["Primary"]
    P -->|Synchronous| S["Failover standby"]
    P -->|Asynchronous| R["Read replica"]
    API -->|Candidates| C["Redis"]
    API -->|Miss| R
```

[Open editable Draw.io diagram](assets/news-feed-read-scale.drawio)

## Write path

The primary still commits posts, follows and unfollows with synchronous replication:

```mermaid
flowchart LR
  n0["Client"]
  n1["API Gateway"]
  n2["News Feed API"]
  n3["PostgreSQL Primary"]
  n0 --> n1 --> n2 --> n3
```

The transaction returns after reaching the persistence confirmation boundary of the second version. This version does not have a business queue, nor does it wait for the background to generate a feed.

## Home feed read path

```mermaid
flowchart LR
  C[Client] --> G[API Gateway] --> F[Feed Query API]
  F --> R[Redis: Following / Post / First screen cache]
  F -->|miss| PG[PostgreSQL Read Replica: Follow JOIN Post]
```

Basic steps:

1. Query the short TTL first screen cache.
2. When there is a miss, the first version of Feed SQL is executed on the read replica.
3. Fetch post bodies in batches and populate the post cache.
4. Use the last returned `(created_at, post_id)` pair as the next page cursor.
5. The first page of results is cached with a short TTL, subsequent pages are generally not cached.

## Why still keep JOIN?

The purpose of this release is to isolate and scale read workloads, not to change the data model. As long as the read replica can still complete queries within the SLO, retaining the JOIN avoids prematurely introducing the consistency cost of the derived feed.

## Read replica is unavailable

- Feed Query API switches to healthy replicas.
- When all replicas are unavailable, return acceptable fresh caches first.
- Rate-limit fallback to the primary to protect post and follow writes.

A read replica serves queries and may lag. The synchronous standby protects acknowledged writes and must remain ready for promotion.

[Back to the version guide](README.md)
