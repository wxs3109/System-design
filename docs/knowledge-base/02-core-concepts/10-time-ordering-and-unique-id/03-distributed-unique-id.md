# Distributed Unique IDs

## Requirements for an identifier

- Must IDs be globally unique or only unique within one tenant?
- Does the application need approximate time order or offline generation?
- Are identifiers predictable? Do they reveal creation time, worker identity or traffic volume?
- How large are the index entries, and will routing by ID spread the load?

## Comparing ID generation strategies

| Solution | Advantages | Disadvantages | Suitability |
|---|---|---|---|
| Database sequence | Compact, simple allocation | Requires coordinated allocation, can reveal volume and does not imply commit order | Internal primary keys |
| Range allocation | Fewer calls to a central allocator | Node failure leaves gaps | Multiple writers where gaps are acceptable |
| Random UUID (v4) | Local generation, difficult to predict with a secure random source | Random inserts can increase index costs | Public resource IDs |
| Time-prefixed IDs such as UUIDv7 or ULID | Local generation and approximate time order | Expose time and do not guarantee event order within a millisecond | Logs and events |
| Snowflake-style 64-bit ID | Compact, roughly time-ordered, high throughput | Requires clock and worker ID management | High-volume internal keys |
| Content addressing | Identical bytes yield the same identifier for deduplication | Editing the content changes the identifier | Immutable blobs and definition versions |

## Snowflake-style identifiers

Combine a time field, a worker identifier and a per-time-unit sequence. This permits local generation with a compact index and approximate time ordering.

- Keep worker assignments unique across live generators and safe across restarts.
- If the clock moves backward, pause or advance a durable logical time instead of reusing a previous range.
- When the sequence is exhausted, wait for the next time unit rather than wrapping.
- Hash the ID for routing if range partitioning concentrates all new writes on one shard.

## Public and internal IDs

Sequential public IDs can reveal business volume and make resources easy to enumerate. A random public ID can coexist with a compact internal key. Neither replaces tenant and authorization checks.

## Resource IDs and idempotency keys

| Identifier | Meaning |
|---|---|
| `resource_id` | The object being created or updated |
| `idempotency_key` | One logical request or business intent, scoped to the caller, tenant and operation; not the caller's identity |
| `event_id` | One recorded change, stable across redelivery |
| `operation_id` | One logical operation, potentially spanning multiple executions |
| `attempt_id` | One execution attempt |

Within the API's retention window, retry a creation with the original scoped key and matching payload to recover the same resource ID. Each worker execution gets a new attempt ID. Authenticate the caller separately.

## Choosing a short code for a URL

For the [URL shortener](../../06-case-design/02-specific-application-system/01-url-shortener/README.md), choose a code that meets these requirements:

- Fit the allowed URL length;
- Prevent collisions from overwriting existing mappings;
- Support concurrent generation at peak load;
- Resist enumeration if required;
- Spread requests across shards.

Common choices:

- **Sequence encoded in Base62:** compact and predictable. Use one allocator or disjoint ranges to avoid collisions.
- **Random Base62:** generate locally, insert conditionally and retry collisions. Collisions become more frequent as the namespace fills.
- **Truncated URL hash:** handle collisions explicitly and decide whether the same URL can have several short codes.

## Identifying operations and worker attempts

In [From Item to Operation](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/08-from-item-to-operation-define-how-to-become-a-run.md#triggers-and-submission-keys):

- `operation_id` identifies one logical operation across executions;
- `attempt_id` identifies one worker execution;
- A scoped `idempotency_key` lets a retried submission return the same operation;
- A content hash can identify an immutable definition version;
- Scope lookups by tenant and propagate only the correlation IDs needed for diagnostics.

## Identifier design checklist

- Within which namespace must IDs be unique, and what happens on collision?
- Is approximate time order enough, or is an explicit sequence required?
- How does the generator handle clock rollback, sequence exhaustion and worker ID reuse?
- Will the ID cause shard hotspots or random B-tree inserts?
- Will external exposure reveal information or facilitate enumeration?
- Are different identities used for a business intent, resource, event, and execution attempt?
