# Designing a collaborative editor

## Case portrait

| Dimensions | Focus |
|---|---|
| Primary Archetype | Realtime Shared State |
| Core invariants | Preserve acknowledged edits. Authorized replicas eventually converge to the same revision. Reject edits once permission revocation takes effect, within the 30-second propagation budget. |
| Quality attribute priority | Convergence Correctness → Realtime Latency → Durability |
| Traffic / Data Shape | Long connections, small and high-frequency operations, multiple writers, offline editing and Hot Document |
| Failure strategy | Presence and Cursor can be lost; Operation must be persisted and confirmed; disconnected clients can be restored through Revision Catch-up or Snapshot |
| Security Boundary | Document Permissions, Shared Links, Revocation, Cross-Tenant Isolation, Sensitive Content and Revision History |
| Key Patterns | Operation Log, Revision, Snapshot, OT / CRDT, WebSocket, Presence, Fencing |

## Functional boundaries

- Create and share documents, supporting real-time editing, cursor and online status by multiple people.
- Supports short-term offline modification, reconnection synchronization, version history and recovery.
- Comments, rich text plugins, complex forms and end-to-end encryption as future extensions.

## Service targets and sizing assumptions

- Use operational transformation (OT) with one ordered operation log per document. The example below compares this with a conflict-free replicated data type (CRDT).
- Ordinary document editing broadcast P99 < 200 ms; Ack Operation must be recoverable after the client reconnects.
- After any allowed concurrent editing and message replay, all authorized clients eventually converge to the same Revision Hash.
- Reject new edits within 30 seconds of permission revocation. Presence and cursor updates are ephemeral and expire after 10 seconds.

## End-to-end request flow

1. Read the current snapshot and revision after checking access.
2. Join the document session through a connection gateway.
3. Send each edit with a stable `operation_id` and `base_revision`.
4. Check the current permissions, deduplicate the edit and transform it against concurrent operations if necessary.
5. Persist the operation and assigned revision before acknowledging and broadcasting the change.
6. Periodically compact the log into a new snapshot with a known revision.
7. On reconnect, fetch changes since the last applied revision or load a new snapshot if the cursor is too old. Reconcile pending local edits before resubmitting.

### Why ordering alone is not enough

At revision 7 the text is `AB`. Two clients insert `X` and `Y` at offset 1, between the letters. The server accepts `X` first: revision 8 is `AXB`. Applying the stale offset unchanged would put `Y` before `X`. Our tie rule puts the earlier accepted insert first, so OT transforms the second offset from 1 to 2 against revision 8. Revision 9 is `AXYB`.

A client that already displayed `AYB` rebases its pending `Y` over the accepted `X` and treats the echo of its operation ID as confirmation, not another insert. On reconnect, replay missing revisions in order and check that both clients reach `AXYB`. A sequence CRDT instead gives elements stable identities and deterministic merge rules, allowing independent offline edits at the cost of more metadata. Neither approach grants permission to edit.

## Core topics

- Data boundaries for Document, Operation, Revision, Snapshot and Presence.
- Per-document ordering, idempotent operations and concurrent editing across devices.
- What capabilities OT and CRDT provide respectively, and what rules the application is still responsible for.
- Offline Edit, Reconnect, Catch-up, Conflict Visualization and Convergence verification.
- Session Placement, Fan-out, Snapshot and Backpressure for Hot Document.
- Permission revocation, share link, Revision History, deletion and restoration.

## Essential data and ownership

| Data | Is it authoritative | Typical storage |
|---|---|---|
| Document Metadata / ACL | Yes | Relational / Metadata Store |
| Operation Log | Yes, logs accepted edits | Ordered Log / Partitioned Database |
| Snapshot | Can be reconstructed by Operation, but is a critical recovery point | Object Storage / Document Store |
| Presence / Cursor | No, can be lost | Memory / Ephemeral Store |
| Client Revision Cursor | for Catch-up | Client + Session Store |

## Key trade-offs

- More fine-grained operations improve the collaboration experience, but increase throughput, log and merge costs.
- A single leader simplifies ordering but limits write throughput for a popular document. Failover must fence the old leader.
- More frequent Snapshots shorten recovery time but increase ongoing computing and storage costs.
- Extended offline editing improves usability, but also makes Merge, permission revocation, and user interpretation more complex.

## Interview questions

- Two users insert text at the same position at the same time. How does the client finally converge?
- If the user's permission is revoked during offline editing, how to handle the operation after reconnection?
- When hosting a Hot Document that can be viewed by 100,000 people and edited by thousands of people, which states need to be layered?

## Design exercises in order

1. Operation Log of single document and single Session Server;
2. Revision, Snapshot, Ack and disconnection Catch-up;
3. Concurrent Operation, OT/CRDT boundary and convergence verification;
4. Hot Document, Partition, Failover and Backpressure;
5. ACL, revocation, historical version, recovery and Multi-region.
