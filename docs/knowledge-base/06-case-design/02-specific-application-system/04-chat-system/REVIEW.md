# Chat System: Case review

## Design question

Which event makes a message durable, and what extra evidence proves delivery or reading?

[Scope](README.md) · [Worked design](01-chat-system-the-main-line-of-progressive-design.md) · [Practice](02-chat-system-review-and-practice.md)

## Main-line causal chain

| Pressure | Mechanism |
|---|---|
| latency and polling cost | long-lived WebSocket connections |
| 10 M connections across hundreds of gateways | session routing registry |
| concurrent senders in one conversation | per-conversation sequence, single writer fenced by an ownership epoch |
| client retries after timeout | commit the message and `client_msg_id` deduplication record atomically, then ACK after cross-zone durability |
| devices go offline and reconnect in storms | cursor-based catch-up, jittered reconnect, push notifications |
| groups of 1,000 | Fan-out on write to online devices, read from the conversation log |
| presence at scale | heartbeat TTL, subscribe only to visible contacts |

## Isolated

- [Ordering and delivery states](optional/optional-ordering-and-delivery-states.md)
- [Connection layer and reconnect storms](optional/optional-connection-layer-and-reconnect-storms.md)

## Left out

Huge channels, E2EE protocols, multi-Region, search and edits, cold history: [Parking Lot](PARKING-LOT.md).

## Completion judgment

A learner who can derive the map from polling, define the three delivery states, and explain sequencing, dedup and cursor catch-up under gateway and shard failures has finished this case.
