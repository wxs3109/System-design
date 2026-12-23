# Consistency Decisions and Verification by Case

Use these examples in [Case Design](../../06-case-design/README.md). Start from an invariant, then state what users see during a failure and how to verify recovery.

## Compare consistency requirements

| Operation | Invariant | What may lag | Mechanism | During a partition |
|---|---|---|---|---|
| Payment | One charge per intent; debits balance credits | Receipts and reports | Unique key, ledger transaction and reconciliation | Resolve an unknown outcome by the original key. |
| Booking | One confirmed owner per seat and show | Seat map | Conditional update at the inventory shard | Refuse confirmation without authority. |
| Cart edit | Apply each operation once | Other devices' views | Merge versioned operations | Allow offline edits but revalidate at checkout. |
| News Feed | Authoritative post record and deletion status govern visibility | Follower inboxes, ranking and counts | Outbox, idempotent fan-out and read-time checks | Defer distribution if the post can still commit safely. |
| Chat | Acknowledged messages meet the durability contract | Presence and typing | Conversation sequence and message ID | Display pending until committed. |
| Permissions | Revoked access cannot use a stale grant | New grants if policy permits | Authoritative version check | Fail closed when the required check is unavailable. |
| Likes | One like per user and post | Aggregate count | Unique key and asynchronous counting | Only confirm a new like if the authority can enforce uniqueness. |
| Search | Results cannot bypass visibility checks | New entries | Versioned updates and backfill | Return safe stale results or degrade. |

## Payment and ledger integrity

A timeout on `POST /payments` does not prove failure. Bind each scoped idempotency key to a request fingerprint. Reject reuse with a different amount or payee. Use immutable ledger entries and record refunds as new entries.

Commit a confirmed payment and its balanced ledger entries atomically in the authoritative database. A provider call is outside that transaction. Keep an unresolved charge `PENDING` or `UNKNOWN` until a query, callback or reconciliation establishes its outcome. Without a durable request record, do not promise acceptance.

Publish webhooks from the outbox. Merchants deduplicate by event ID, so a slow merchant need not delay payment confirmation. Test a crash after charging but before responding, duplicate publication and a restore with mismatched consumer offsets.

## Seat ownership during a partition

Route `(show_id, seat_id)` to one authoritative shard. A conditional update checks `expected_version` before granting a hold. Confirm only for the matching order and an unexpired hold, using authoritative time. Include a generation token in expiry tasks so an old task cannot release a renewed or reassigned hold.

The seat map may be cached and labeled “subject to confirmation.” Without a quorum, reject new confirmations or offer a waitlist that promises no seat. Two regions cannot independently confirm the same seat and choose a winner later. Regions can sell disjoint allocations independently, but transferring ownership between them still requires coordination.

## News Feed visibility

- Commit the post and outbox row together. Use a minimum version or authoritative read for the author's own profile.
- Distribute ordinary authors' posts asynchronously. Aim to make 99% of eligible feed entries visible within ten seconds and 99.9% within 60 seconds.
- Use a unique feed entry key and check post versions on replay. Filter authoritative tombstones on reads while clearing derived copies.
- Monitor backlog and rehearse backfill. Removing the slowest follower shard from the write path trades lower publication latency for temporary disagreement between feeds.

Compare [write reliability](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/09-write-reliability.md) and [caching and invalidation](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/11-caching-and-invalidation.md).

## Conversation ordering in chat

A stable sequence per conversation avoids global coordination across unrelated conversations.

1. Reuse `client_message_id` after a timeout.
2. Have the conversation's authoritative writer deduplicate the request and assign a sequence number.
3. Acknowledge only after reaching the promised replication and durability threshold.
4. Push asynchronously. Devices fetch missing sequence ranges when they detect gaps.
5. Carry the parent ID on replies so the UI can resolve missing dependencies.

Presence can be stale. Message durability and membership checks are stricter. Show a pending message rather than a sent checkmark before confirmation.

## From requirements to verification

1. Name the forbidden state or required outcome after success.
2. Identify the source of truth and how to rebuild derived data.
3. Bound coordination to a key, user, order or tenant where possible.
4. State durability, session guarantees and permitted staleness.
5. Choose what each operation does during a partition.
6. Resolve timeouts, duplicates, conflicts, deletion and replay.
7. Verify the promises with metrics and fault tests.

## Monitoring consistency guarantees

| Guarantee | Evidence |
|---|---|
| Replica freshness | Time lag and log-position gap, reported separately |
| Derived view convergence | Oldest unpublished event, consumer lag, dead-letter backlog and p99 visibility delay |
| Session guarantees | Version wait time, primary fallback rate and reads below the requested version (should be 0) |
| Conflict handling | Concurrent versions, discarded writes and manual review backlog |
| Quorum health | Reachable replicas, quorum rejections and leader changes |
| Correctness | Sampled differences, ledger discrepancies and duplicate effects |
| Deletion and access | Tombstone propagation delay and successful reads by the affected principal after revocation takes effect (should be 0) |

## Failure tests

- Partition replicas and resume an old leader. Verify that only one authority can commit.
- Interrupt a response after commit. Retry with the same key and count effects.
- Pause and resume consumers. Measure catch-up and replay older updates after a deletion.
- Fail over to a lagging replica. Check recovery objectives and minimum session versions.
- Restore a backup and align offsets. Count duplicate and missing records.
- Test a future timestamp against later valid writes and change membership during traffic.

## Example interview answer

> Each show and seat has at most one confirmed order. The inventory leader checks the current hold and commits the transition through a quorum. Without a quorum, browsing can use a timestamped map, but confirmation stops. Clients query by the original request key. Monitor commit latency, quorum rejections and stale expiry tasks. Test partitions and old-leader recovery for double sales.
