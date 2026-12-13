# Chat System: Case review

## Conclusion

The case was a short outline. It is now a full case. Original decisions are kept: Realtime Messaging archetype; invariants (acknowledged messages recoverable, stable per-conversation server sequence, no visible duplicates on retry); priority realtime latency → durability → availability; 10 M connections, 1 M messages/s, online P99 < 500 ms; durable ack only after cross-fault-domain persistence; no global ordering; presence stale ≤ 30 s; catch-up within 10 s of reconnecting; groups ≤ 1,000 with huge groups as a separate Fan-out design. The original question "how to define sent, delivered, read" is answered in section 1 of the main line.

Default path:

```text
README → 01 main line → 02 review and practice → stop
```

## Main-line causal chain

```text
Polling
→ WebSocket gateways + session registry + draining
→ single sequencer per conversation, dense seq
→ client_msg_id dedup, ACK after durable write
→ conversation log + cursors, SYNC, push as wake-up
→ store-once group Fan-out up to 1,000
→ TTL presence, advisory
→ failure table
```

## Isolated

- [`optional/optional-ordering-and-delivery-states.md`](optional/optional-ordering-and-delivery-states.md)
- [`optional/optional-connection-layer-and-reconnect-storms.md`](optional/optional-connection-layer-and-reconnect-storms.md)

## Left out

Huge channels, E2EE protocols, multi-Region, search and edits, cold history: [Parking Lot](PARKING-LOT.md).

## Completion judgment

A learner who can derive the map from polling, define the three delivery states, and explain sequencing, dedup and cursor catch-up under gateway and shard failures has finished this case.
