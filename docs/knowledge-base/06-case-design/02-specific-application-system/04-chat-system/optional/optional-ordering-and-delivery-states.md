# Optional: Ordering and delivery states

Review [ordering](../01-chat-system-the-main-line-of-progressive-design.md#6-pressure-2--ordering-inside-a-conversation), [durable acknowledgements](../01-chat-system-the-main-line-of-progressive-design.md#7-pressure-3--retries-and-the-durable-ack), [catch-up](../01-chat-system-the-main-line-of-progressive-design.md#8-pressure-4--offline-devices-multi-device-and-catch-up) before this exercise.

## 1. Assigning seq safely

1. Install a new fencing epoch when the conversation owner changes. The store rejects a stale owner even when the requested sequence number is still free.
2. Check the current epoch and the previous committed sequence. In one atomic operation, append at `last_seq + 1`, advance the counter and store the client message ID with its sequence.
3. Acknowledge only after durable replication. On timeout, look up the client message ID with a strongly consistent read and resume the conditional operation if necessary. Reading only the maximum sequence does not identify the message.

This design allocates a number only when the append commits. If gaps are allowed instead, the server must distinguish a permanent gap from a delayed message before clients advance their contiguous cursor. See [leases and fencing](../../../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md).

## 2. Dedup window

The dedup table keeps `client_msg_id` for 24 h. A client that retries after more than 24 h (an outbox that was stuck for a day) could create a duplicate; clients cap outbox retries at a few hours and show failure after that.

## 3. Delivered and read at scale

- Devices send `RECEIVED up_to_seq` batched (once per sync or every few seconds), not per message.
- For 1:1 chats the sender gets a "delivered" update when the peer's max device cursor passes `seq`; for groups, "delivered to all" is rarely shown and expensive — show "read by N" on demand.
- Cursors only move forward: `UPDATE ... SET read_seq = max(read_seq, :new)`, so out-of-order receipts are harmless.

## 4. Client rendering

- Local outbox messages are shown with a pending marker at the end of the conversation.
- On ACK they move to their `seq` position; if other members' messages got earlier seqs, the pending message may move up visually — accept it, or render pending messages separately.
- Duplicates from push + SYNC are ignored by `(conv, seq)` key on the device.
