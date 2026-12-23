# Primary keys, unique keys and references

A primary key identifies a record. A business uniqueness constraint prevents two records from representing the same business fact. A reference connects records through stable keys.

## Choosing a stable primary key

Choose a key that is unique within its namespace, stable over the object's lifetime and safe to reference from APIs and events.

### Natural Key

The natural key comes from the business, such as a catalog number. The advantage is that it has direct meaning, but the risk is that the business rules may change.

Email, username, and mobile phone number are generally not suitable as User primary keys because they will change, be reused, or require privacy processing.

### Surrogate Key

Surrogate keys do not carry business meaning:

| Selection | Common properties | Things to note |
|---|---|---|
| Database auto-increment ID | Compact and simple to generate for a single database | Independent writers need coordination. Sequential IDs may reveal volume. |
| Random UUID | Nodes can generate IDs independently | Larger keys and random inserts can reduce index locality |
| Time-ordered IDs | Can be generated across nodes with approximate time order | Need to understand clocks, collision boundaries, and information exposure |

See [Time, Sequence and Unique ID](../../02-core-concepts/10-time-ordering-and-unique-id/) for generation and sorting semantics.

### Composite Primary Key

Relationships and scoped objects often use composite keys:

```text
Follow PRIMARY KEY (follower_id, followee_id)
WorkspaceItem PRIMARY KEY (tenant_id, item_id)
```

Here `item_id` is unique within a tenant. If IDs are only unique within a workspace, include `workspace_id` in the key and in references. Wider keys may increase index and reference sizes.

## Business uniqueness beyond the primary key

```sql
CREATE TABLE posts (
    post_id          BIGINT PRIMARY KEY,
    author_id        BIGINT NOT NULL,
    idempotency_key  VARCHAR(64) NOT NULL,
    content          TEXT NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL,
    deleted_at       TIMESTAMPTZ,
    state            VARCHAR(32) NOT NULL,
    visibility       VARCHAR(32) NOT NULL,
    UNIQUE (author_id, idempotency_key)
);
```

`post_id` identifies a post. The unique pair `(author_id, idempotency_key)` prevents a second insert for the same operation. On a retry, verify that the payload matches and return the original result. Reject reuse of a key for a different request.

| Stable ID | Business Unique Key | Meaning |
|---|---|---|
| `user_id` | Normalized `username` | Username cannot be repeated |
| `payment_id` | `(provider, provider_payment_id)` | The same external payment can only correspond to one record |
| `item_id` | `(tenant_id, workspace_id, normalized_name)` | Unique name within Workspace |
| `reservation_id` | At most one active reservation per `(show_id, seat_id)` | Preventing overbooking of seats |

The reservation example might require a conditional unique constraint or a conditional update of an authoritative inventory record. For specific concurrency protection, see [Concurrency Control and Distributed Transactions](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/).

## References and historical snapshots

`Post.author_id` refers to `User.user_id`. In a tenant-scoped system, an operation references an item by `(tenant_id, item_id)`. A display name is a poor reference because it may change.

Preserve a historical snapshot when the old value matters: the price paid, the invoice address or the definition version an operation executed. A copied display name on a feed entry has a different purpose. It may need to follow profile edits and deletions. Keep the author ID and specify the refresh policy.

## Tenant-scoped keys

Scope records, uniqueness checks, reads, audit events, deletion jobs and object mappings to the authorized tenant. A claim in a login token alone does not enforce that scope.

For example, the item name `Report` may appear in two workspaces of the same tenant, but not twice in one workspace. Apply the naming rules (such as case folding for case-insensitive names) before checking uniqueness:

```sql
UNIQUE (tenant_id, workspace_id, normalized_name)
```

Background tasks and events should also carry verified tenant context to avoid cross-tenant operations based on an item ID alone. See [Multi-tenant data layout](../08-multi-tenant-data-layout/) for the complete layout.

## Key choices by case

### News Feed

```text
Post: PRIMARY KEY (post_id)
Post: UNIQUE (author_id, idempotency_key)
Follow: PRIMARY KEY (follower_id, followee_id)
```

The post primary key identifies the record. The author and idempotency key prevent duplicate posts. The follow primary key prevents duplicate active relationships.

### Payment

```text
Payment: PRIMARY KEY (payment_id)
Payment: UNIQUE (provider, provider_payment_id)
```

Creating a new internal ID with each retry does not prevent the same external payment from being processed twice.

### Multi-tenant platform

```text
Item(tenant_id, workspace_id, item_id, ...)
Operation(tenant_id, item_id, operation_id, definition_version, ...)
```

The operation stores the tenant, stable item ID and definition version it used, so a later rename or edit does not change the meaning of a past run.

## Key design checklist

- [ ] Verify that primary keys remain stable after creation.
- [ ] Enforce business uniqueness separately from surrogate identity.
- [ ] Use stable IDs rather than display names in references.
- [ ] Label historical snapshots and distinguish them from refreshable copies.
- [ ] Include the appropriate tenant scope in constraints and access paths.
- [ ] Check whether exposed IDs reveal timing or business volume.

[Data modeling overview](README.md)
