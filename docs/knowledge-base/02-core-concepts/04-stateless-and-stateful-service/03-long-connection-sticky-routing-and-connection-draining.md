# Long-Lived Connections, Sticky Routing and Connection Draining

An open socket and its buffers live on one node. Durable messages need not. **Keep the connection local, store business facts durably and recover from a cursor.**

## When is Sticky Routing needed?

Use affinity when directing related work to the same owner avoids moving state. Distinguish a live connection from a new request that must locate its owner:

- An existing WebSocket already terminates on one node. A separate delivery request must locate that node;
- A partition worker maintains an in-memory index for a set of keys;
- Repeatedly loading large session contexts from shared storage is too expensive;
- The protocol handshake produces a state that is only valid for the current connection.

Do not enable affinity for independent HTTP requests without a locality requirement. It can skew load, concentrate failures and complicate rolling deployments.

## Routing methods and choices

| Method | Advantages | Risks |
|---|---|---|
| Hash the session ID modulo node count | Independent of client IP | Changing node count remaps many sessions |
| Consistent hashing | Limits remapping when membership changes | A hot key can still overwhelm one node |
| Connection directory | Maps each connection ID to its current host | Stale entries require expiry and retry rules |
| Broker topic or partition | Decouples the sender from the connection host | Adds a hop, possible redelivery and backlog |

IP affinity can concentrate users behind a shared proxy on one instance. A mobile client can also change addresses mid-session.

## Reconnecting and replaying missed messages

Deployments, network changes, idle timeouts and failures all interrupt connections. Define a recovery protocol:

1. Back off exponentially with jitter to spread reconnects over time.
2. Send the last contiguous acknowledged sequence number or resume token when reconnecting.
3. Replay missing messages from durable storage and resume live delivery without a gap.
4. Perform a full resynchronization if the gap exceeds retention.
5. Deduplicate messages by `message_id`.
6. Expire presence records so a disconnected user does not appear online indefinitely.

Heartbeats help detect a broken connection. They cannot reconstruct missed messages.

## Draining connections before deployment or scale-in

1. Mark the instance `DRAINING` and remove it from new connection routing.
2. Notify existing clients to reconnect with jitter. Allow a bounded grace period.
3. Persist acknowledged offsets and checkpoints as work completes.
4. At the deadline, close remaining connections and exit.

Align load balancer propagation time, idle timeouts and the application grace period. A connection that never closes must not block deployment indefinitely.

## Case: Chat System

A chat gateway maps connection IDs to local sockets. A presence service maintains expiring online status. The authoritative message store assigns sequence numbers per conversation and persists messages. If a push misses a reconnecting client, the client can fetch the gap by sequence number.

Durable messages and replay add storage and coordination costs. In return, clients can reconnect to another gateway without relying on one process to remember delivery progress. See [Chat System](../../06-case-design/02-specific-application-system/04-chat-system/README.md).
