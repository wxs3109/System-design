# Chat System: Parking Lot

Not required to finish this case. Reopen only on a real trigger.

## 1. Very large groups and broadcast channels

Reopen when: groups above 1,000 members or one-to-many channels are a product requirement.

Then: Fan-out on read for idle members, push only to active ones, no per-member delivered state, sampled read counts, rate limits on who may post, a separate tier for hot channels. See [Fan-out and aggregation](../../../05-general-design-patterns/05-fan-out-and-aggregation/README.md).

## 2. End-to-end encryption protocol

Reopen when: the server must not be able to read messages.

Then: per-device identity keys, key distribution, session establishment, group key management, multi-device history transfer, and the loss of server-side search, previews in push and moderation.

## 3. Multi-Region

Reopen when: users on several continents need < 500 ms, or Region loss must not stop messaging.

Then: home Region per conversation (sequencer stays single-writer), cross-Region gateway forwarding, what happens to a conversation whose home Region is down. See [Cell and multi-Region topology](../../../05-general-design-patterns/09-cell-and-multi-region-topology/README.md).

## 4. Search and message editing

Reopen when: users must search history or edit / delete sent messages.

Then: a search index as a derived view (impossible server-side under E2EE); edits as new events referencing the original `seq`; deletion propagation to every device.

## 5. Cold storage of history

Reopen when: 6 PB/year dominates cost.

Then: time-bucketed partitions moved to object storage; slower history reads; clients keep local history.

## 6. Reopening rules

A topic enters the main line only if a real requirement or measured bottleneck appears, it changes architecture, invariants, capacity or failure semantics, and you can state the scenario that fails without it.
