# Identifying State and Its Owner

Before calling a service stateless, list what a process holds. Can a replacement reconstruct what it needs from a request, durable records and logs? Distinguish losing performance from losing a business fact.

## What can disappear with an instance?

| State | Example | Consequence of loss | Typical home |
|---|---|---|---|
| Authoritative fact | Balance, post, seat ownership | Incorrect result or permanent loss | Durable database with constraints |
| Coordination | Lease, leader epoch, task owner | Concurrent writers or stalled work | Coordination store with fencing |
| Session | Login context | Sign-in required again | Shared session store or signed claims |
| Connection | Socket, subscriptions, send buffer | Interrupted delivery | Connection host plus a durable resume cursor |
| Derived view | Search index, feed inbox | Stale or incomplete reads | Rebuildable store with source offsets |
| Cache | Configuration snapshot | Slower reads | Local or shared cache |
| Progress | Consumer offset, job checkpoint | Repeated or missed work | Durable checkpoint coordinated with output |

## Assign an authority to each fact

In News Feed, the post store owns post content and deletion state. The follow store owns relationships. Feed inboxes and search indexes are derived views, and hot caches are disposable. A missing inbox can be rebuilt from posts, relationships and logs. An inbox cannot reconstruct every post: it contains only entries selected for distribution. That asymmetry determines backup priorities and restore order.

## When to externalize state

Externalize shared state that must survive restarts, enforce uniqueness, support transactions or provide an audit trail. Keep a socket, request-local calculation or disposable cache local. A partition worker can keep an in-memory index if a durable log or checkpoint makes recovery possible.

Remote access costs a network round trip and adds a dependency. A shared session store may be worth that cost; moving every fine-grained stream update off the worker can destroy locality. Measure access frequency and recovery time.

## Define the state lifecycle

- **Creation:** which operation creates the state, and what commits atomically?
- **Update:** who can write, and what prevents conflicting changes?
- **Expiry:** does time or a business transition invalidate the state?
- **Recovery:** which facts, logs or backups restore it?
- **Deletion:** what prevents old events or caches from restoring deleted data?
- **Monitoring:** how are stale data, lost progress or competing owners detected?

For a 30-minute login session, specify whether activity renews the expiry, how revocation reaches other regions and what happens if the store is unavailable. A TTL alone answers none of those questions.

## Operations and attempts

An operation represents one business intent. Each attempt represents one worker execution. Persist both IDs and the committed outcome. A lost heartbeat alone cannot tell the scheduler whether the operation finished.

```mermaid
flowchart TD
    O[One operation] --> A[Attempt 1]
    O --> B[Attempt 2]
    A --> X[Expired token rejected]
    B --> Y[Current token commits]
```

Install the newer fencing token at the commit store before allowing the replacement to publish. Check that token and commit the result atomically. A late result from the first attempt cannot overwrite the winner. Compare [Operation and Job scheduling domain](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/02-business-domain-design/05-operation-and-job-scheduling-domain.md#authoritative-records).
