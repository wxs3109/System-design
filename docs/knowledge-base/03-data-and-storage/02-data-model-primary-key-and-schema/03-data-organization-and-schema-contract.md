# Data organization and schema contracts

Once you know the objects and keys, decide who owns each fact, what can be copied for reads and how to interpret state, time and version fields.

## Normalization and write ownership

Normalization limits redundant facts and the inconsistencies that arise when several records can change independently. For example, keep account status on the user record and reference the author from each post:

```text
User(user_id, account_state, ...)
Post(post_id, author_id, ...)
```

Changing account status now takes one authoritative update, not a rewrite of every post that could fail partway through. This works well for shared, frequently updated facts and unbounded collections. Reads may need joins or multiple fetches.

## Denormalization: Duplicate fields for explicit read paths

```text
FeedItem(
  viewer_id, post_id, author_id,
  author_display_name_snapshot,
  created_at, rank_key
)
```

Copying a small display field can save a remote read on every page. It increases write work and creates a copy that can go stale. Define how edits, deletions and permission changes propagate and how to rebuild the view.

Prefer this trade-off for frequent, predictable reads with a clear freshness budget. Do not rely on stale balances or permissions when current values are required. See [derived read models](../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md).

## Embedding versus references

- **Embed** small, bounded values that belong to one parent and change with it, such as notification preferences or the shipping address captured on an order.
- **Reference** records with their own lifecycle, permissions, sorting or pagination, such as a user's posts or a video's playback events. Use references for shared objects and unbounded collections.

Even if the application usually reads two records together, consider update frequency, size and contention.

## State fields and transitions

Independent flags such as `is_held` and `is_expired` can contradict each other. Model mutually exclusive stages as one state. Keep separate state machines for independent processes such as payment and reservation.

```text
Reservation(
  reservation_id,
  state,  // HELD, CONFIRMED, EXPIRED, CANCELLED
  held_at, expires_at, confirmed_at, cancelled_at,
  version
)
```

A state field alone does not enforce legal transitions. Check the expected state and version atomically before updating. Record transition events if an audit requires the full history. See [state machines, compensation and reconciliation](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md).

## Timestamp semantics

| Field | Meaning |
|---|---|
| `created_at` | Authoritative record creation time |
| `occurred_at` | The actual time when the business event occurred |
| `received_at` | The time when the system received the request or event |
| `updated_at` | Authoritative record last modified time |
| `expires_at` | Lease or resource expiration time |
| `deleted_at` | Time of logical deletion |

Sorting also requires a unique tie-breaker:

```sql
ORDER BY created_at DESC, post_id DESC
```

See [stable ordering and cursor pagination](../../02-core-concepts/10-time-ordering-and-unique-id/04-stable-ordering-and-cursor-pagination.md) for handling ties across pages.

## Schema versions during rolling upgrades

1. Add optional fields or safe defaults.
2. Deploy readers that understand both formats.
3. Update writers while preserving compatibility with remaining readers.
4. Backfill existing records and verify coverage and invariants.
5. Retire old fields and code only after their consumers are gone.

Event schema versions and item definition versions solve different problems:

```text
event_type = "PostPublished"
schema_version = 2

Item.definition_version = 17
Operation.definition_version = 16
```

The event version tells a consumer how to decode the payload. An operation records the definition it actually ran, even if the item has since changed. See [schema evolution and data lifecycle](../09-schema-evolution-and-data-life-cycle/README.md).

## Schema examples

### News Feed

- `Post` is authoritative and `FeedItem` is a rebuildable, denormalized record;
- FeedItem can copy small display fields, but cannot override current permissions or deletion state;
- The user record does not embed the list of posts;
- `(created_at, post_id)` gives chronological pages a stable order.

### Ticket Booking

```text
SeatInventory(show_id, seat_id, state, hold_id, expires_at, version)
Reservation(reservation_id, user_id, show_id, state, expires_at)
Payment(payment_id, reservation_id, provider, provider_payment_id, state)
```

- Inventory records own seat status;
- Reservations and payments have separate lifecycles;
- `UNIQUE (provider, provider_payment_id)` identifies one external payment, not the payer, who may make many payments;
- Reservation uses states instead of conflicting boolean fields.

### Multi-tenant platform

```text
Item(tenant_id, workspace_id, item_id, definition_version, state, ...)
Operation(tenant_id, item_id, operation_id, definition_version, state, ...)
Attempt(tenant_id, operation_id, attempt_id, lease_until, fencing_token, ...)
```

Each record carries tenant scope. The operation fixes the definition version. A retry creates another attempt for the same operation, not another business request.

## Schema review checklist

- [ ] Identify one authoritative write path for each mutable fact.
- [ ] Define sources, freshness targets and deletion rules for copied fields.
- [ ] Bound the size of embedded collections.
- [ ] Reject invalid state transitions and conflicting updates.
- [ ] Define timestamp semantics and a stable sort tie-breaker.
- [ ] Test mixed versions of readers and writers before removing fields.

[Data modeling overview](README.md)
