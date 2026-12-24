# Design Chat System

This case trains how to start from two clients exchanging messages through one server, and let long-lived connections, session routing, a per-conversation message log, sequence numbers, idempotent send, offline catch-up, group Fan-out, presence and push notifications appear only when connection count, ordering, durability, reconnection storms or group size force them. It is not a copy of any messaging product.

Default learning path:

1. This article: scope, assumptions, core model, architecture map, completion criteria.
2. [Progressive Design Main Line](01-chat-system-the-main-line-of-progressive-design.md).
3. [Review and Practice](02-chat-system-review-and-practice.md).

For optional topics, see [further practice](#further-practice). End-to-end encryption protocols, very large channels, calls, search and multi-Region active-active stay in the [Parking Lot](PARKING-LOT.md).

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Scope](#2-functional-boundaries); [Service targets](#3-non-functional-assumptions) |
| Estimation | [Connections, messages and storage](01-chat-system-the-main-line-of-progressive-design.md#2-estimates-that-change-decisions) |
| API and Data Model | [Message frames](01-chat-system-the-main-line-of-progressive-design.md#1-requirements-and-the-external-contract); [Data model](01-chat-system-the-main-line-of-progressive-design.md#3-data-model) |
| High-Level Architecture | [Connection gateways and delivery](#5-target-architecture-map) |
| Deep Dive | [Sequencing](01-chat-system-the-main-line-of-progressive-design.md#6-pressure-2--ordering-inside-a-conversation); [Multi-device catch-up](01-chat-system-the-main-line-of-progressive-design.md#8-pressure-4--offline-devices-multi-device-and-catch-up) |
| Trade-offs and Extensions | [Group fan-out](01-chat-system-the-main-line-of-progressive-design.md#9-pressure-5--group-fan-out); [Variations](02-chat-system-review-and-practice.md#4-variations) |

## 1. Case portrait

| Dimension | This case |
|---|---|
| Primary archetype | Realtime messaging with connection state |
| Core invariants | An acknowledged message is durable and recoverable; within one conversation every member sees messages in the same server-assigned sequence; retries within the 24-hour deduplication window do not produce user-visible duplicates |
| Quality-attribute priority | Message durability → availability → realtime latency |
| Traffic / data shape | 10 M concurrent long connections; peak 1 M messages/s of ~1 KB; average group Fan-out ~5; reconnection bursts after gateway or network failures |
| Failure strategy | Presence may be stale (90 s); after disconnect the client catches up by cursor; the server never returns a durable ack before persistence |
| Security boundaries | Device identity, conversation membership checks on send and read, message privacy, spam and malicious attachments |
| Key patterns | WebSocket Gateway, session routing, per-conversation message log, per-conversation sequence, idempotent send, cursor catch-up, Fan-out, push notification |

## 2. Functional boundaries

In scope:

- One-to-one and group conversations up to 1,000 members.
- Send / receive text messages in real time; attachments by reference to object storage.
- Multi-device: one user on phone, desktop and web at once, all in sync.
- Offline delivery and history sync by cursor.
- Delivery states: sent (server-acknowledged), delivered (reached a device), read.
- Presence (online / last seen) and push notifications for offline devices.

Out of scope:

- Channels / broadcast groups beyond 1,000 members (an independent Fan-out design; see [Parking Lot](PARKING-LOT.md#1-very-large-groups-and-broadcast-channels)).
- End-to-end encryption protocol design (the boundary is described; the protocol is not).
- Voice / video calls, stories, payments, bots platform.
- Message search, editing history, global ordering across conversations.

## 3. Non-functional assumptions

| Item | Assumption |
|---|---|
| Users | ~100 M daily active; 10 M concurrent connections at peak (devices, not users) |
| Messages | Peak 1 M messages/s sent; average ~200 k/s → ~17 B messages/day |
| Message size | ~1 KB stored with metadata (text bodies are usually much smaller; attachments are references) |
| Fan-out | Average 5 recipient devices per message → ~5 M device deliveries/s at peak |
| Latency | Online end-to-end (sender send → recipient device receives) P99 < 500 ms within a Region |
| Durability | Ack only after the message is durable across fault domains (replicated to ≥ 2 zones) |
| Ordering | Per conversation, by server sequence; no global ordering across conversations |
| Presence | May be up to 90 s stale, counted from the last good heartbeat |
| Reconnect | After disconnect, the client starts cursor catch-up within 10 s of reconnecting |
| Retention | Server history 1 year → ~17 TB/day × 365 ≈ 6 PB raw, ~18 PB with 3 replicas |
| Group size | ≤ 1,000 members in the basic design |

## 4. Core model

| Concept | Meaning |
|---|---|
| Conversation | 1:1 or group; has a member list and a monotonically increasing `seq` |
| Message | `(conversation_id, seq)` unique; `client_msg_id` from the sender for dedup; sender, timestamp, body or attachment ref |
| Device | A logged-in client instance with its own connection and push token |
| Cursor | Per device per conversation: the last contiguous `seq` received and the last one read; the user read cursor is the maximum read across devices |
| Session route | `device_id → gateway instance` while connected |

## 5. Target architecture map

```mermaid
flowchart TD
    Dev[Devices] <-->|WebSocket| GW[Connection Gateways]
    GW --> Chat[Chat Service]
    Chat --> Seq[Per-conversation sequencer = owner of conversation shard]
    Chat --> Log[(Message Store, partitioned by conversation + time bucket)]
    Chat --> Members[(Membership Store)]
    Chat --> Fan[Fan-out workers]
    Fan --> Route[(Session Route Registry)]
    Fan --> GW
    Fan --> Push[Push Notification Service]
    GW --> Presence[(Presence, TTL heartbeats)]
    Dev -->|attachments| Obj[(Object Storage via pre-signed URL)]
```

What justifies each part of the design?

| Pressure | Mechanism |
|---|---|
| latency and polling cost | long-lived WebSocket connections |
| 10 M connections across hundreds of gateways | session routing registry |
| concurrent senders in one conversation | per-conversation sequence, single writer fenced by an ownership epoch |
| client retries after timeout | commit the message and `client_msg_id` deduplication record atomically, then ACK after cross-zone durability |
| devices go offline and reconnect in storms | cursor-based catch-up, jittered reconnect, push notifications |
| groups of 1,000 | Fan-out on write to online devices, read from the conversation log |
| presence at scale | heartbeat TTL, subscribe only to visible contacts |

## 6. Core invariants

1. The server returns a durable ack (`SENT`) only after the message is persisted across fault domains with its sequence.
2. `(conversation_id, seq)` is unique and gap-free per conversation as observed by readers of the log; every member sees the same order.
3. Within the 24-hour retry window, `(conversation_id, sender_device, client_msg_id)` identifies at most one stored message.
4. Real-time push is an optimization; the conversation log plus cursors is the source of truth, so any lost push is recovered by catch-up.
5. Sending to and reading from a conversation require current membership.
6. Presence is advisory: no correctness decision depends on it.

## 7. Core topics and links

- Long connections and routing: [Long connection, sticky routing and connection draining](../../../02-core-concepts/04-stateless-and-stateful-service/03-long-connection-sticky-routing-and-connection-draining.md).
- Ordering: [Event ordering and logical clock](../../../02-core-concepts/10-time-ordering-and-unique-id/02-event-ordering-and-logical-clock.md), [Stable ordering and cursor pagination](../../../02-core-concepts/10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md).
- Dedup: [Message idempotency, deduplication and out-of-order](../../../02-core-concepts/06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md).
- Fan-out: [Fan-out and aggregation](../../../05-general-design-patterns/05-fan-out-and-aggregation/README.md).
- Delivery boundary: [Reliable delivery, success boundary and consistency](../../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md).
- Hot conversations: [Hotspot and cross-shard operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md).

## 8. Completion criteria

Without the documents you can:

- Size the gateway fleet, message store and Fan-out from the assumptions.
- Trace one message from send to delivery, and define sent, delivered and read precisely.
- Explain why ordering is per conversation and who assigns the sequence.
- Make a retried send idempotent and say when the client may show "sent".
- Recover a device that was offline for an hour, and a gateway that crashed with 50 k connections.
- Explain when Fan-out on write stops working for large groups.

## Further practice

[Connection layer and reconnect storms](optional/optional-connection-layer-and-reconnect-storms.md), [Ordering and delivery states](optional/optional-ordering-and-delivery-states.md). See also the [case review](REVIEW.md) and [deferred design questions](PARKING-LOT.md).
