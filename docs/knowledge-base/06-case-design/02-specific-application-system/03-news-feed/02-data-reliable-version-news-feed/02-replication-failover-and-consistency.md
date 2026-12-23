# Replication, Failover and Consistency

## Topology

```mermaid
flowchart LR
  API[News Feed API] --> P[DB Proxy / Stable Endpoint] --> PR[Primary]
  PR --> SB[synchronous standby]
  PR --> DR[asynchronous DR replica]
```

Synchronous Standby protects against single node failures; asynchronous DR replica and WAL Archive protect against larger-scale failures.

## Write confirmation

Primary writes the transaction to WAL and waits for confirmation from local persistence and synchronous replicas before committing. The trade-off is:

- Waiting for replicas: higher latency, but single-node RPO can be 0;
- Only wait for Primary: lower latency, but confirmed writes may be lost if Primary becomes corrupted before replication.

This version chooses the former because Post and Follow are non-reconstructible facts.

## Failover

1. Health Monitor determines that Primary is unavailable.
2. Fencing prevents the old Primary from continuing to accept writes to avoid split brain.
3. Select the Standby that has been caught up to the target WAL position and promote it to the new Primary.
4. The Stable Endpoint points to the new Primary.
5. The application re-establishes the connection and retries the idempotent request.

Changing DNS alone is not fencing. Without it, both primaries could accept conflicting follow changes or post deletions.

## Uncertain result

The client received a timeout during commit and the transaction may have succeeded. The solution is not to blindly retry:

- Retry post creation with the original `Idempotency-Key` and payload.
- A unique pair prevents duplicate active follows, but does not distinguish separate follow intervals. Deduplicate retried operations by request ID or check the expected relationship version so a delayed unfollow cannot undo a later follow.
- For post deletion, verify the owner and return the recorded outcome if the post is already deleted.

## Why Standby is not responsible for reading

The standby is reserved for failover. Independent [read replicas](../03-read-the-extended-version-news-feed/README.md) can scale queries without putting the failover target under the same load.

[Back to the version guide](README.md)
