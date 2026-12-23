# Objects, relationships and aggregate boundaries

Distinguish objects with independent identities from values that belong to another object. Some relationships also carry business state.

## Entities and stable identity

If an object needs to be individually referenced, updated, audited, or deleted, it should generally have a stable ID:

```text
Post(post_id, author_id, content, state, created_at)
Video(video_id, owner_id, state, source_object_key)
Reservation(reservation_id, user_id, show_id, state, expires_at)
```

Names and titles change and are not a substitute for stable IDs.

## Value objects

A value object belongs to another object and needs no independent identity:

```text
Money(amount, currency)
ImageVariant(width, height, object_key)
Address(city, region, postal_code, ...)
```

An image variant may become an entity if it later requires independent retries, audits, authorizations, and lifecycles. Boundaries depend on business operations, not type names.

## Relationships with their own state

The following relationship is more than just two IDs:

```text
Follow(follower_id, followee_id, created_at)
```

A relationship may record pending or blocked status, how it started and notification preferences. At this point it should be modeled explicitly rather than stored as a list of IDs on the user.

## Aggregate boundaries and atomicity

An aggregate groups records that must preserve an invariant together. It is different from a SQL aggregation such as `SUM`.

- **Order**
  - `order_id`: stable identifier
  - `customer_id`: reference to the customer
  - `state`: current order status
  - `total_amount`: sum of line amounts in this example
  - `OrderLine[]`: the order's line items

If the total must equal the sum of line amounts after every change, commit the affected lines and total in one atomic transaction. The customer has a separate lifecycle and may be referenced by many orders. Changing customer details should not rewrite order history.

Orders can still save a snapshot of the address and display name when the order was placed, because historical transactions need to reproduce the facts at that time. This is intentionally redundant.

## Bounded aggregates

Embedding every post, follower and notification in a user record creates unbounded growth. Small updates contend on one large record, and independent pagination and retention become difficult. Reading data together is not enough to justify embedding. Ask which invariants require atomic updates and how large the collection can grow.

## Three cases

### News Feed

- User and Post have independent life cycles and are referenced by ID;
- Follow itself expresses the current relationship and start time;
- User does not embed the Post list because the list is unbounded and requires paging;
- FeedItem is a read view and does not share the authoritative life cycle with Post.

### Ticket Booking

- Seat inventory identifies a seat within a show;
- A reservation has its own status and expiration time;
- Payment has a provider-issued payment ID and an independent life cycle;
- Reference the payment separately from seat inventory.

### Multi-tenant data platform

- Item is an object saved by the user; Operation represents one requested run;
- Attempt is an actual execution of Operation;
- A retry may create a new attempt but must reuse the original operation ID;
- After the Item is updated, the old Operation must still be able to indicate the definition version it executes.

## Aggregate checklist

- [ ] Assign a stable ID and lifecycle to each entity.
- [ ] Model relationship attributes explicitly.
- [ ] Place each invariant within an atomic transaction boundary the store supports.
- [ ] Keep unbounded collections out of the parent record.
- [ ] Distinguish historical snapshots from current authoritative facts.

[Data modeling overview](README.md)
