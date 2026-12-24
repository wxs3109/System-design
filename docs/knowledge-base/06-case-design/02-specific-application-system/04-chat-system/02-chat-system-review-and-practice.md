# Chat System: Review and practice

Read the [main line](01-chat-system-the-main-line-of-progressive-design.md), close it, and rebuild the design in 45 minutes.

## 1. A 45-minute interview walkthrough

| Minute | What to do | What to say |
|---|---|---|
| 0–5 | Requirements | 1:1 and groups ≤ 1,000, multi-device, offline, sent/delivered/read, presence, push. Out: huge channels, calls, E2EE protocol, search |
| 5–10 | Estimates | 10 M connections → ~400 gateways; 1 M msg/s × 1 KB = 1 GB/s; × 5 Fan-out = 5 M deliveries/s; 17 TB/day; 330 k heartbeats/s |
| 10–15 | Contract + model | SEND / ACK / MSG / RECEIVED / READ / SYNC; define sent, delivered, read; messages partitioned by conversation plus a time bucket, ordered by seq |
| 15–20 | Minimal → WebSocket | Polling cost; gateways; session registry; draining |
| 20–27 | Ordering | Single sequencer per conversation via partition ownership; dense seq and gap detection |
| 27–32 | Retries | client_msg_id, dedup at the sequencer, ACK after cross-zone durability |
| 32–37 | Offline + multi-device | Log + cursors, SYNC on reconnect, push notifications as a wake-up |
| 37–41 | Groups | Store once, Fan-out notifications; why 1,000 is the limit |
| 41–44 | Presence + failures | TTL heartbeats, advisory; gateway crash, shard failover, zone loss |
| 44–45 | Wrap-up | [Parking Lot](PARKING-LOT.md) items and their triggers |

## 2. Follow-up questions with model answers

**How do you guarantee ordering?** Per conversation only. The store checks the owner epoch and previous `last_seq`, then commits the append, sequence advance and deduplication record atomically. A new owner installs a higher epoch before resuming. Clients render by `seq`. Cross-conversation order is not promised, which keeps the system shardable.

**Why not use timestamps?** Clocks on different servers skew, and two messages can share a millisecond. Timestamps are for display; `seq` is for order.

**What if the sender's ACK is lost?** The client retries with the same `client_msg_id`; the sequencer finds it in the dedup table and returns the original `seq`. The user sees one message.

**What if the server crashes after storing but before Fan-out?** Fan-out is driven by a durable queue (or by scanning the log from the last delivered `seq`), so it resumes. Even if a push is lost, recipients get the message on SYNC.

**How does a phone that was offline for a day catch up?** SYNC sends the last `inbox_version` the device saved and returns the conversations that changed after it; the client pages messages by `seq` from its cursor in each one. No per-device queue exists.

**How do you know which gateway a user is on?** Session route registry `device_id → gateway_id` with heartbeat TTL. Fan-out groups recipients by gateway and sends one batch per gateway.

**How do you deploy gateways without dropping 10 M users?** Drain: stop new connections on the instance, ask connected clients to reconnect with random delay over several minutes, then terminate. Reconnecting clients SYNC, so nothing is lost.

**Why limit groups to 1,000?** Each message costs O(members) inbox updates and pushes. At 1,000 that is bounded; at 1 M members a single message becomes a million writes and a push storm. Large channels switch to a pull model.

**How is "read" shown in a group?** Per-user read cursors; "read by N" is computed on demand by counting cursors ≥ seq. No per-message, per-member rows.

**Where does presence come from?** Gateway heartbeats into an in-memory store with TTL; clients subscribe for visible contacts. Stale up to 90 s by contract (heartbeat every 30 s, TTL 90 s).

**What about end-to-end encryption?** The server handles ciphertext; sequencing, dedup, Fan-out and cursors still work. What changes is key management per device and the loss of server-side search and moderation.

## 3. Common mistakes

- Returning "sent" when the gateway receives the frame, before durable storage.
- Global ordering or a single global sequencer.
- Ordering by client or server timestamps.
- A per-recipient copy of every message for large groups.
- Treating push notifications or WebSocket pushes as the delivery guarantee.
- Writing presence heartbeats into the message database.
- Forgetting reconnect storms: all clients of a crashed gateway reconnecting in the same second.
- Using a sticky load balancer as the routing mechanism — it routes connections in, not messages to a specific device.

## 4. Variations

| Variation | What changes |
|---|---|
| Broadcast channels (1 M subscribers) | Fan-out on read, no delivered state, sampled counts, CDN-like distribution |
| Customer-support chat | Routing to agents, queues, SLAs; conversation assignment becomes the hard part |
| Live comments on a stream | Ordering may be relaxed, messages ephemeral, heavy Fan-out per room, drop under load |
| Notifications system | One-way, no ordering per conversation, user preferences and rate limits dominate |
| Collaborative editing | Ordering of operations within a document, CRDT / OT — a different consistency problem |

## 5. Self-check

1. How many gateways, and which resource limits connections per gateway?
2. Define sent, delivered and read, and who produces each.
3. Who assigns `seq`, and what happens when that owner fails?
4. Where is the dedup check, and why is it race-free there?
5. How does a device detect it missed a message?
6. Why is there no per-device message queue?
7. What breaks first as group size grows from 1,000 to 100,000?
8. Which component can be stale, and by how much, without violating any invariant?
