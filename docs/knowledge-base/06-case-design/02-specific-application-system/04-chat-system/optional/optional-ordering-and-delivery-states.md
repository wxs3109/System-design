# Optional: Ordering and delivery states

Deepens sections 6–8 of the [main line](../01-chat-system-the-main-line-of-progressive-design.md).

## 1. Assigning seq safely

The owner keeps `last_seq` in memory. For each accepted message:

```text
seq = last_seq + 1
append (conv, seq, ...) with condition "seq not present"   -- fencing against a stale owner
on success: last_seq = seq; ACK
on failure (timeout): do not reuse seq blindly — reread the stored max seq first
```

- **Fencing:** after a failover, a paused old owner may still try to append. The conditional write on `(conv, seq)`, or a lease epoch stored with each append, rejects it. See [Optimistic lock, pessimistic lock and lease](../../../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md).
- **Gaps:** if the append times out but actually succeeded, rereading the max seq finds it, so no gap or duplicate seq. If the append truly failed, the seq is reused for the next message. "Reread" must be a linearizable read (for example a serial / quorum read on a lightweight-transaction store); on an eventually consistent read, a slow in-flight write could land after the reread and collide with the reused seq — the conditional insert then rejects one of them, and that sender must retry. Readers therefore see a dense sequence.
- If a design allows gaps (for example seq from a counter service before the append), clients must not wait forever for a missing seq; they fetch it and, if absent after a bound, skip it. Dense sequences make the client simpler.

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
