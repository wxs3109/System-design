# Chat System: progressive design

Numbers come from the [README](README.md#3-non-functional-assumptions): 10 M concurrent connections, peak 1 M messages/s, ~5 deliveries per message, online P99 < 500 ms, ack only after cross-zone durability, groups ≤ 1,000.

## 1. Requirements and the external contract

Client ↔ server frames over one connection per device:

```text
→ SEND   {conversation_id, client_msg_id, body | attachment_ref}
← ACK    {client_msg_id, seq, server_ts}            -- message is durable
← ERROR  {client_msg_id, reason}                    -- not stored; safe to retry
← MSG    {conversation_id, seq, sender, body, ...}  -- new message for this device
→ RECEIVED {conversation_id, up_to_seq}             -- device cursor (drives "delivered")
→ READ     {conversation_id, up_to_seq}             -- user read cursor (drives "read")
→ SYNC   {inbox_version}                            -- after reconnect; returns changed conversations
```

State definitions — the most common interview follow-up:

| State | Exact meaning | Who decides |
|---|---|---|
| Sent | Server stored the message durably and assigned `seq` (`ACK` received) | Server |
| Delivered | At least one recipient device reported `RECEIVED` with `up_to_seq ≥ seq` | Recipient device cursor |
| Read | Recipient user reported `READ` with `up_to_seq ≥ seq` | Recipient read cursor |

Timeout without `ACK`: the outcome is unknown. Within the deduplication window the client retries with the same `client_msg_id`; the server returns the original `seq` if the first attempt was stored.

## 2. Estimates that change decisions

| Quantity | Calculation | What it decides |
|---|---|---|
| Gateways | 10 M connections ÷ ~50 k per instance (memory and file descriptors, TLS) ≈ 200; ×2 for headroom and failure → ~400 | Connection state must be distributed; routing to the right gateway is a first-class problem |
| Ingest | 1 M msg/s × 1 KB = 1 GB/s at peak | Message store must be partitioned; one database cannot take it |
| Deliveries | 1 M × 5 = 5 M device pushes/s | Fan-out must be parallel and asynchronous with respect to the sender's ack |
| Storage | ~200 k/s avg × 86,400 × 1 KB ≈ 17 TB/day; 1 year ≈ 6 PB raw | Append-optimized, partitioned by conversation plus a time bucket; cold tiering later |
| Heartbeats | 10 M ÷ 30 s ≈ 330 k/s | Presence writes are larger than many systems' total traffic; keep them in memory with TTL, never in the message store |
| Reconnect storm | One gateway with 50 k connections dies; clients reconnect within ~10 s → 5 k connects/s, each with a SYNC | Reconnect must be jittered and SYNC must be cheap (only conversations with new messages) |

## 3. Data model

```text
messages     partition key: (conversation_id, time_bucket)   clustering: seq
             (seq, sender_device, client_msg_id, server_ts, body | attachment_ref)
message_buckets (conversation_id, time_bucket, first_seq)  -- finds the bucket that holds a seq
conversations (conversation_id, type, member_count, owner_epoch, last_seq)
members      (conversation_id, user_id, role, joined_seq, left_seq?)
             index: user_id → conversations
user_inbox   (user_id, conversation_id, last_seq, last_preview, inbox_version)  -- for the chat list
inbox_heads  (user_id, inbox_version)  -- per-user counter of inbox changes
cursors      (user_id, device_id, conversation_id, received_seq, device_read_seq)
user_reads   (user_id, conversation_id, read_seq)  -- max reported read across devices
dedup        (conversation_id, sender_device, client_msg_id) → (seq, payload_hash), TTL 24 h
```

Store the log **once per conversation**, not once per recipient. `time_bucket` (for example one day) keeps a long conversation from growing one partition forever. The sequencer chooses it from the server time and never goes back to an older bucket, so `seq` still rises from bucket to bucket. A wide-column store such as Cassandra, ScyllaDB or HBase fits the pattern of appending to a partition and reading ranges by sequence. Transaction support can be limited. Verify that the chosen layout supports a [fenced append](01-chat-system-the-main-line-of-progressive-design.md#6-pressure-2--ordering-inside-a-conversation): check the epoch and `last_seq`, append the message, advance `last_seq` and save the deduplication record in one atomic operation. When a new bucket starts, the same operation inserts its `message_buckets` row. These rows are in different tables, so the store must be able to commit them together, for example because it keeps all rows of one conversation on one shard. See [Data model, primary key and schema](../../../03-data-and-storage/02-data-model-primary-key-and-schema/README.md).

`joined_seq` limits what a new group member may read (no history before joining, if that is the product rule).

## 4. Minimal design

One server, clients poll `GET /messages?since=...` every 2 s, messages in one table with an auto-increment ID.

It works for a demo. It fails on latency (average 1 s added by polling), cost (10 M devices × 0.5 req/s = 5 M requests/s of mostly empty responses) and scale (one table).

## 5. Pressure 1 — real-time delivery: long-lived connections and routing

**Mechanism:** each device keeps one WebSocket (or MQTT / HTTP/2 stream on mobile) to a **Connection Gateway**. The gateway holds connections and does nothing else: authenticate the device on connect, forward frames to the Chat Service, push frames down.

Now the server must find the gateway for a recipient device:

- **Session Route Registry**: `device_id → gateway_id`, written on connect, deleted on disconnect, with a TTL refreshed by heartbeat so a crashed gateway's entries expire. An in-memory replicated store (for example Redis) fits: 10 M entries × ~100 B = 1 GB.
- Fan-out workers look up recipients' devices, group by gateway, and send one batch per gateway over internal RPC.
- Alternative: gateways subscribe to a pub/sub topic per user. Simpler lookup, but millions of topics and subscription churn on reconnect; the registry is easier to reason about.

The gateway layer is stateful; deploys must **drain**: stop accepting new connections, tell clients to reconnect with jitter over minutes, then stop. See [Long connection, sticky routing and connection draining](../../../02-core-concepts/04-stateless-and-stateful-service/03-long-connection-sticky-routing-and-connection-draining.md) and [Connection layer and reconnect storms](optional/optional-connection-layer-and-reconnect-storms.md).

Guarantee: online delivery without polling. Boundary: the registry may be briefly wrong (device moved gateways); a push to the wrong gateway is dropped, and the device recovers through catch-up (invariant 4).

## 6. Pressure 2 — ordering inside a conversation

Two members send at the same moment from different gateways. If each Chat Service instance stamps its local clock, members can see different orders, and clock skew can place a reply before its question.

**Mechanism:** each conversation has one sequencer. Hash the conversation ID to an owner shard. On failover, install a higher ownership epoch in the log store before accepting sends. Each append must match the active epoch and previous `last_seq`. A unique sequence key alone cannot reject a paused owner writing an unused number.

```mermaid
sequenceDiagram
    participant A as Sender device
    participant G as Gateway
    participant C as Chat shard (owner of conv)
    participant L as Message Store
    participant F as Fan-out
    A->>G: SEND client_msg_id=42
    G->>C: forward
    C->>C: check membership and dedup key, propose last_seq + 1 on a miss
    C->>L: if epoch and last_seq match, atomically append, advance last_seq and store dedup record
    L-->>C: committed seq, durable in 2+ zones
    C-->>G: ACK seq
    G-->>A: ACK seq
    C->>F: deliver (conv, seq)
```

- Ordering is per conversation only; nothing orders messages across conversations, which is exactly what keeps the sequencer shardable.
- A hot group (1,000 members all typing) still has a single owner. Each append waits for the one before it, so with 2–5 ms per cross-zone commit, one message per append gives only ~200–500 messages/s. If the owner puts the waiting messages together in one append (batching), it handles a few thousand messages/s, far above any human group. Truly hot broadcast channels are a [Parking Lot](PARKING-LOT.md#1-very-large-groups-and-broadcast-channels) topic.
- Clients display by `seq`; if a device sees `seq` 41 then 43, it knows 42 is missing and fetches it. Gaps are detectable because the sequence is dense.

Details, including how to resolve a timed-out append without creating a gap: [Ordering and delivery states](optional/optional-ordering-and-delivery-states.md). Background: [Event ordering and logical clock](../../../02-core-concepts/10-time-ordering-and-unique-id/02-event-ordering-and-logical-clock.md).

## 7. Pressure 3 — retries and the durable ack

Mobile networks drop. The client sent, the server stored, the ACK was lost; the client resends.

**Mechanism:**

- Client generates `client_msg_id` once per message and keeps it across retries (and app restarts — it is stored in the local outbox).
- Check `(conversation_id, sender_device, client_msg_id)`. On a hit, verify the payload and return the stored `seq`. On a miss, atomically append, advance the sequence and record the deduplication result. Bound automatic retries to less than the 24-hour deduplication window.
- ACK is sent only after the store confirms replication to at least two zones. Sending ACK earlier (after the gateway received the frame, or after writing to a local queue) would let a crash lose a message the user saw as "sent" — the invariant forbids it.
- Client UI: one tick for "sending" (local), "sent" only on ACK.

For sizing, allow a few milliseconds for a cross-zone write as an initial estimate. Measure replication latency under load against the 500 ms delivery budget. See [Message idempotency, deduplication and out-of-order](../../../02-core-concepts/06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md).

## 8. Pressure 4 — offline devices, multi-device and catch-up

Devices go offline for seconds (tunnel) or days. A user has three devices. Pushing messages into a per-device queue would multiply storage by device count and lose messages for any device that was not registered at send time.

**Mechanism: cursor-based sync from the conversation log.**

- Each device advances `received_seq` only through the last contiguous message stored locally. Its `device_read_seq` records how far the user has read on that device. Apply receipts with `max(old, reported)` so a delayed receipt cannot move a cursor back.
- `inbox_version` counts the inbox changes of one user. Each `user_inbox` update adds 1 to the user's counter in `inbox_heads` and stores the new value in the changed row, in one transaction. It is not a message `seq` and is never compared with one.
- On reconnect, the client sends `SYNC` with the `inbox_version` it last saved. The server returns the `user_inbox` rows with a higher `inbox_version` (the conversations that changed, each with its `last_seq`) and the current version. For each of them the client pages `messages WHERE conv = ? AND seq > cursor`, starting in the bucket that holds the cursor, with [cursor pagination](../../../02-core-concepts/10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md).
- The client saves the new `inbox_version` only after it has stored those messages. If it stops halfway, the next `SYNC` returns the same conversations again.
- Real-time pushes and catch-up use the same `seq`, so duplicates are ignored by the client (it already has that `seq`).
- A new device starts with no `inbox_version` and an empty cursor and loads recent history on demand.

**Example:** the phone received through 42 and read through 40. The laptop received and read through 45. The sender sees 45 as read, and the user-level cursor clears the unread badge on both devices. The phone still syncs from 42, not 45, or it would skip messages 43–45. If only a shared unread badge is needed, keep the user read maximum without persisting individual device read positions.

**Push notifications:** if a recipient has no connected device (registry miss), the Fan-out worker sends a notification through the platform push services (APNs, FCM). Push is best effort and may be delayed or collapsed by the platform; it only wakes the app, which then syncs. The message content in the notification may be omitted for privacy.

Guarantee: any device eventually has every message, in order, regardless of which pushes were lost. Cost: `user_inbox` is updated for every member on every message — that is the real write Fan-out of this design.

## 9. Pressure 5 — group Fan-out

A message to a 1,000-member group means up to 1,000 inbox updates and up to ~3,000 device pushes.

| Strategy | Write cost | Read cost | Fits |
|---|---|---|---|
| Fan-out on write (copy message into each member's inbox) | O(members) copies of the body | Cheap | Small groups only; storage × members |
| Store once in the conversation log, Fan-out **notifications** on write | O(members) small inbox / cursor updates + pushes to online devices | One range read per conversation | Groups up to ~1,000 — this design |
| Fan-out on read (members pull) | O(1) | Members poll many conversations | Huge channels where most members are idle |

**Decision:** store once; Fan-out workers, partitioned by conversation, read the member list (cached), update `user_inbox.last_seq` and `inbox_version` (can be batched / coalesced), and push to online devices grouped by gateway. Fan-out runs after the ACK, asynchronously, through a durable queue keyed by conversation so a worker crash resumes delivery. The owner can crash between the ACK and the enqueue, so the queue must not be the only record: the owner keeps a per-conversation `fanned_out_seq`, and a new owner (or a periodic sweep) re-enqueues `(fanned_out_seq, last_seq]` from the log. Duplicates are harmless because devices dedup by `(conv, seq)`. Average Fan-out 5 → 5 M device deliveries/s; a 1,000-member group burst is bounded by the group limit.

Beyond 1,000 members the inbox update cost and push storms change the design (pull model, sampled read receipts, no per-member "delivered" tracking): [Parking Lot](PARKING-LOT.md#1-very-large-groups-and-broadcast-channels). See [Fan-out and aggregation](../../../05-general-design-patterns/05-fan-out-and-aggregation/README.md).

Read receipts in groups: store per-user read cursors; show "read by N" computed on demand, not a per-message, per-member matrix.

## 10. Pressure 6 — presence

330 k heartbeats/s and "who is online" queries for every contact list.

- Presence lives in an in-memory store: `user_id → {online, last_seen}` with a TTL of 90 s counted from the last good heartbeat, refreshed by gateway heartbeats (batched per gateway, not one write per device). Devices send a heartbeat every 30 s, so one lost heartbeat does not show a user as offline.
- Clients subscribe to presence only for contacts on screen; changes are pushed through the same gateway path, debounced (no flapping on short disconnects).
- Presence may be stale for up to 90 s: a device that disappears right after a heartbeat looks online until the TTL ends. No delivery decision depends on it; delivery uses the session registry.

For users with huge contact lists, presence Fan-out is capped (only mutual contacts, or lazy query). This is the easiest place to save cost and the hardest to get exactly right, so it is explicitly advisory.

## 11. Pressure 7 — failures

| Failure | User-visible result | Recovery |
|---|---|---|
| Gateway crash (50 k connections) | Those devices disconnect; messages sent to them in flight are not pushed | Clients reconnect with jitter to other gateways, SYNC by cursor; registry entries expire by TTL |
| Chat shard owner crash | Sends for its conversations fail or time out for seconds | After the lease expires, the new owner installs a higher epoch in the store, then reads the committed `last_seq`. Clients retry with the same `client_msg_id`. |
| Message store zone down | Writes continue if the store's replication quorum still spans 2 zones; otherwise sends return ERROR (never a false ACK) | Zone recovery and repair |
| Fan-out backlog | Online delivery slows beyond 500 ms; nothing lost | Queue absorbs, workers scale; clients still get messages on SYNC |
| Push service delay | Offline users notified late | Best effort; app sync on open |
| Registry stale | A push goes to the wrong gateway and is dropped | Device catches up by cursor on its next activity or heartbeat-driven sync |

The ordering of guarantees under failure is the priority in the portrait: latency degrades first, durability never. See [Failure model, timeout and overload protection](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/01-failure-model-timeout-and-overload-protection.md) and [Queueing, backpressure and overload protection](../../../02-core-concepts/02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md).

## 12. Security boundaries

- Device identity: each device has its own credential; revoking a device closes its connection and stops its push token.
- Membership is checked on send (by the sequencer) and on history read; removed members stop receiving at their `left_seq`.
- Attachments: uploaded directly to object storage with pre-signed URLs; downloads are pre-signed and short-lived; malware scanning before recipients can fetch.
- Spam: per-device send rate limits, new-account limits for messaging strangers, report flow.
- Encryption: TLS on every hop by default. With end-to-end encryption the server stores ciphertext and the design above is unchanged for ordering and delivery, but server-side search, moderation and multi-device history need per-device key distribution — a [Parking Lot](PARKING-LOT.md#2-end-to-end-encryption-protocol) topic.

## 13. Where to stop

Stop when the [README map](README.md#5-target-architecture-map) is derived and you can defend the durable ack, per-conversation sequencing, idempotent retry, cursor catch-up and group Fan-out for ≤ 1,000 members. Huge channels, E2EE protocols, search, calls and multi-Region active-active are out of the main line.
