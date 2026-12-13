# File Sync: Parking Lot

Not needed to complete the case. Reopen a topic only when its signal appears.

## 1. Real-time co-editing

Reopen when: users must edit the same document simultaneously. Requires operation-level sync (OT or CRDT), a per-document ordering service and presence; the file-level conflict copy is no longer acceptable for those formats.

## 2. End-to-end encryption

Reopen when: the server must not read content. Server-side dedup, malware scanning, previews and search disappear or move to clients; sharing becomes key wrapping per member; revocation requires key rotation for future versions.

## 3. Multi-region active-active

Reopen when: a namespace must accept writes in two regions during a partition. Per-namespace home region with failover is the next step; true multi-writer needs conflict handling on the journal itself. See [Cell and Multi-Region Topology](../../../05-general-design-patterns/09-cell-and-multi-region-topology/README.md).

## 4. LAN sync and delta encoding

Reopen when: bandwidth cost or office networks dominate. Peer-to-peer block transfer inside a LAN; binary delta (rsync-style) for formats where content-defined chunking still uploads too much.

## 5. Compliance and enterprise features

Legal hold, retention policies, eDiscovery, audit logs, data residency, admin-managed devices and remote wipe.

## 6. Search, previews and thumbnails

Derived views built from change events; they never sit on the sync path.

## 7. Reopening rule

A topic enters the main line only if it changes the architecture, an invariant, the dominant capacity or the failure semantics, and you can name the scenario that fails without it.
