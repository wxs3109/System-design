# Ticket Booking: Progressive Design Mainline

## 1. Requirements and scope

Clarify first:

- **Reserved seating or general admission?** Both. Reserved seating means a specific row is contended; general admission (GA) is a counter. The core mechanism is the same conditional update.
- **Do buyers get time to pay?** Yes: a hold with TTL. That decision creates most of the state machine.
- **What does "sold" mean?** Inventory marks a seat `SOLD` to one order. Only after payment capture and seat assignment are both confirmed can the order become `Confirmed` and issue tickets asynchronously.
- **What is the hot case?** One 50,000-seat show with 2,000,000 people arriving at on-sale time. Everything else is easy.

## 2. Estimates that change decisions

| Quantity | Calculation | Result | Decision it forces |
|---|---|---|---|
| Normal traffic | Assume 10M daily visitors × 10 reads/day and 100 reads per booking write | ~1,160 reads/s and ~12 writes/s on average (≈ 200 orders/min at 3–4 writes each); ~5,000 reads/s at the normal daily peak | Cache browsing independently; these averages cannot size an on-sale burst |
| Demand vs supply | 2M arrivals, 50k seats, ~2.5 seats/order | ~20,000 orders can succeed; ~99% of arrivals will not get tickets | Fairness and honest "sold out" matter more than raw throughput; most traffic must be turned away cheaply |
| Reads | 2M users refreshing seat map every few seconds | ~1M QPS on one event | Availability must come from a cache / read model and CDN; the inventory DB cannot serve it |
| Uncontrolled holds | Everyone clicks at T+0 | ~100k hold attempts/s, mostly on the best few thousand seats | Contention, not throughput, is the problem; admission control is required |
| Core write capacity | One event's inventory on one shard; a conditional update ~1–2 ms, a few thousand/s per shard | ~2,000–5,000 seat updates/s | Admit buyers at a rate the shard sustains with headroom |
| Admission | 2,000 buyers/min × 3 min choosing seats | About 6,000 concurrent buyers; 20,000 orders in 10–20 min at 50–100% conversion | Two million arrivals would take 1,000 minutes to admit. Stop admission on sellout and notify the remaining queue. |
| Holds pending | 2,000 holds/min × 2.5 seats = 5,000 seats/min; a hold lasts 3 min on average (assumed) and at most 5 min (TTL, without a payment extension) | ~15,000 seats held at once on average; 25,000 is the upper bound | Hold expiry must return seats quickly (30 s) or the show looks sold out while seats are idle |

Key insight to say aloud: the inventory core handles only thousands of writes/s per event; the design's job is to make sure only that much reaches it. Note that 2,000 admissions/min is only ~35 buyers/s, i.e. ~100–200 seat writes/s including retries on taken seats, far below the shard ceiling. The rate is set by how fast the seats can usefully be sold (20,000 orders in 10–20 min) and by keeping hold contention low, not by raw write capacity; that headroom is what lets a failover or retry burst be absorbed.

## 3. API and data model

`GET /events/{id}/seats` reads availability. `POST /holds` takes the event and seat IDs; `POST /bookings` takes the resulting `hold_id` and creates an order for the authenticated holder. Require a separate idempotency key for each write and reuse it on retries.

```text
seat_inventory(event_id, seat_id, state, hold_id, hold_expires_at, order_id, version)
holds(hold_id, event_id, user_id, seat_ids[], expires_at, status)
orders(order_id, user_id, event_id, hold_id, amount, state, idempotency_key, payment_ref)
ga_inventory(event_id, section_id, total, held, sold)  -- for general admission
```

`seat_inventory` is the source of truth for seats; everything else derives from it or from `orders`. See [Source of Truth and Derived View](../../../03-data-and-storage/05-source-of-truth-and-derived-view/README.md).

## 4. Minimal design and the first failure

```mermaid
flowchart LR
    U[Buyer] --> App[Booking service]
    App --> DB[(seats, orders)]
    App --> PAY[Payment provider]
```

Naive flow: `SELECT state FROM seats WHERE seat='A12'` → if available, charge card → `UPDATE seats SET state='SOLD'`.

Two buyers both read `AVAILABLE`, both are charged, both get A12: a double sale (invariant 2 broken). This is a lost update; see [Concurrent Update and Isolation Level](../../../02-core-concepts/09-concurrency-control-and-distributed-transactions/01-concurrent-update-and-isolation-level.md).

## 5. Pressure: concurrent buyers on the same seat

### Mechanism: conditional update

Make the check and the write one atomic statement:

```sql
UPDATE seat_inventory
SET state = 'HELD', hold_id = :h,
    hold_expires_at = now() + interval '5 minutes',
    version = version + 1
WHERE event_id = :e AND seat_id IN (:s1, :s2, :s3)
  AND (state = 'AVAILABLE' OR (state = 'HELD' AND hold_expires_at <= now()));
-- succeed only if affected rows = 3, otherwise roll back the transaction
```

- Multi-seat holds are all-or-nothing in one transaction on one shard (all seats of an event live together).
- Once a hold expires, another buyer can reserve the seat without waiting for cleanup. A late payment [cannot authorize ticket issuance under the expired hold](README.md#5-core-invariants), even if no one else has claimed the seat.

For general admission, reserve a quantity with one conditional write. Require a positive quantity and one affected row; persist the hold identity and expiry in the same transaction.

```sql
UPDATE ga_inventory
SET held = held + :n
WHERE event_id = :e AND section_id = :s
  AND :n > 0 AND held + sold + :n <= total;
```

Alternatives:

| Option | Cost |
|---|---|
| `SELECT ... FOR UPDATE` then update | Also correct; holds row locks across a round trip, worse under contention |
| Optimistic update with `WHERE version = :seen` | Avoids locking during the read, but many buyers retry on a hot seat. Check availability too. Neither this nor a pessimistic row lock replaces a timed reservation during checkout. |
| Distributed lock (Redis) per seat | Adds a second source of truth; lock expiry during a GC pause can double-sell unless the DB write is still conditional (fencing). If the DB write is conditional anyway, the lock is redundant |
| Serializable isolation | Correct, but retries explode under contention |

Guarantee: invariant 1 and 2 hold even with retries and many service instances, because the database row decides.

## 6. Pressure: buyers need time to pay, and many abandon

### Mechanism: hold with TTL and an expiry path

- A hold lasts 5 minutes. The UI shows a countdown.
- Expired holds are released by two independent paths: the conditional update above treats them as available (lazy), and a sweeper releases them proactively every ~10 s so the read model shows them as available within 30 s.
- A hold is converted to an order only by another conditional update: `state='HELD' AND hold_id=:h AND hold_expires_at > now()` (invariant 3).

Why TTL, not "until the user leaves": you cannot detect leaving; abandoned carts are the majority on hot sales.

Cost: with a 5-minute TTL, ~15,000 seats are held at once if a hold lasts 3 minutes on average, and up to 25,000 if every hold runs to the TTL. Some of them never sell; shorter TTL frees them faster but fails slow payers. TTL is a business knob, not a technical one.

## 7. Pressure: payment is remote, slow and sometimes unknown

### The failure windows

1. Buyer double-clicks "Pay".
2. Our call to the provider times out: was the card charged?
3. Payment succeeds but the provider's webhook arrives after the hold expired.
4. We crash after the provider charged but before we recorded it.

### Mechanism: order state machine with idempotency and reconciliation

The diagram shows the recommended **authorize first** flow: the card is charged (captured) only after all seats are secured. The other option is to **charge first** (immediate capture). Then a successful charge does not prove seat ownership: if the seats cannot be secured, the order must go through `RefundPending` to `Refunded`. Authorize first avoids most refunds.

```mermaid
stateDiagram-v2
    [*] --> PendingPayment: CreateOrder from valid hold
    PendingPayment --> PaymentInFlight: Pay(idempotency key)
    PaymentInFlight --> Authorized: provider authorizes
    PaymentInFlight --> PaymentFailed: provider declined
    PaymentInFlight --> PaymentUnknown: timeout / crash
    PaymentUnknown --> Authorized: query or webhook says authorized
    PaymentUnknown --> PaymentFailed: query says not authorized
    PaymentFailed --> PendingPayment: retry within hold
    PaymentFailed --> Expired: hold expired
    PendingPayment --> Expired: hold TTL passed
    Authorized --> Capturing: all seats SOLD conditionally
    Authorized --> Expired: cannot secure all seats, void authorization
    Capturing --> Capturing: timeout, query the same capture
    Capturing --> Confirmed: capture succeeds
    Capturing --> Expired: capture fails for certain, release seats
    Confirmed --> Issued: tickets generated
    Issued --> Cancelled: refund policy
```

### Payment attempts and seat ownership

- `order_id` is created before calling the provider. Each payment **attempt** gets a key derived from it (`order_id:attempt_n`), stored on the order before the call. A double click or a timeout retry reuses the current attempt's key, so the provider charges at most once (invariant 4). A new attempt number is allowed only after the previous attempt is definitively `PaymentFailed` (declined); reusing the old key would just replay the cached decline, and a new key while the old outcome is unknown risks a double charge.
- Prefer **authorize then capture**: authorize the card, convert hold → `SOLD`, then capture. If the seat conversion fails, void the authorization. If capture times out, keep the seats assigned and query the original attempt. Release them only on definitive failure; never issue on authorization alone.
- On timeout, the order goes to `PaymentUnknown`, the buyer sees "processing", and a worker queries the provider by idempotency key. Never charge again blindly.
- **Expiry race:** in one inventory transaction check the order's buyer, hold ID and unexpired deadline against the database clock for every seat. An expired hold never authorizes a sale. A late success may still complete **only** if a fresh conditional acquisition of the exact set succeeds under [section 5](01-ticket-booking-progressive-design-mainline.md#5-pressure-concurrent-buyers-on-the-same-seat). If another buyer holds even one seat or has bought it, roll back the whole acquisition and void the authorization or automatically refund a capture. On replay, seats already sold to this order count as success, not a reason to refund.
- A short **grace extension** while payment is in flight makes this rare: the extension is a conditional update on the seat rows themselves (`hold_id=:h AND hold_expires_at > now()` → push `hold_expires_at` by, say, 2 minutes), because the seat row, not the order, is what the takeover condition reads.
- The order DB writes state changes and an outbox row in one transaction; the event bus publishes `OrderConfirmed` for ticket issuance and the read model. See [Reliable Event Publishing Path](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md).
- **Reconciliation** runs continuously: compare provider settlement reports with orders. Any captured payment without `Confirmed`/`Refunded` is a defect to fix (invariant 5). See [DLQ, Replay, Reconciliation and Verification](../../../02-core-concepts/06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md).

This is a Saga: local steps (hold, order, sold) plus remote steps (authorize, capture) with compensations (release, void, refund). See [Saga and Business Workflow](../../../05-general-design-patterns/06-saga-and-business-workflow/README.md). Details: [Payment State Machine and Reconciliation](optional/optional-payment-state-machine-and-reconciliation.md).

## 8. Pressure: one million reads per second on one event

### Mechanism: separate the read path

- Event pages, images and static seat map geometry from the CDN.
- Seat **availability** comes from a read model (for example an in-memory cache keyed by event and section, holding a compact bitmap of available seats) updated from inventory change events and a periodic snapshot. 50,000 seats is ~6 KB as a bitmap, so the whole event fits in memory on every read node.
- Admitted buyers poll the cached map every few seconds; availability may be that stale. The truth is the conditional update: a buyer who clicks a seat that just went is told `UNAVAILABLE` and shown fresh availability.
- Search and listing use a separate, eventually consistent index such as Elasticsearch.

Cost: users sometimes see a seat that is gone; this is the explicit trade for serving 1M QPS from cache. See [Read Scaling and Derived Read Model](../../../05-general-design-patterns/02-read-scaling-and-derived-read-model/README.md).

## 9. Pressure: 100,000 hold attempts per second on a few thousand seats

### Why the current design fails

Even with correct conditional updates, one event's shard sees 100k/s attempts, almost all failing on the same hot rows. Lock waits grow, latency explodes, the shard falls over, and then nobody buys, which is the worst outcome for correctness, fairness and revenue at once.

### Mechanism: virtual waiting room

1. Before on-sale, users land on a static waiting page from the CDN. At T+0 each gets a randomized or arrival-ordered queue position (policy decided by the business and published).
2. The waiting room admits users at the configured rate (~2,000/min) by issuing a signed, short-lived **admission token** bound to user and event.
3. The API gateway rejects booking calls for that event without a valid token. Only admitted users reach inventory.
4. The admission rate is adjusted from inventory metrics (hold latency, error rate) and stops when inventory is sold out; remaining users are told "sold out" instead of waiting.

```mermaid
sequenceDiagram
    participant U as Buyer
    participant W as Waiting Room
    participant G as Gateway
    participant I as Inventory
    U->>W: join queue (event 42)
    W-->>U: position 183,214, estimated wait
    W-->>U: admission token (signed, 10 min, user+event)
    U->>G: Hold(seats, token)
    G->>G: verify token, per-user limits
    G->>I: conditional update
    I-->>U: HELD(expires_at)
```

Guarantees: inventory load is bounded by design; queue order is enforced server-side and logged (invariant 6). Costs: users wait; the waiting room itself must scale to millions of connections (mostly static polling of position, cheap from edge). Fairness options are in [Waiting Room and Fairness](optional/optional-waiting-room-and-fairness.md). Generic overload reasoning: [Queueing, Backpressure and Overload Protection](../../../02-core-concepts/02-latency-throughput-and-tail-latency/05-queueing-backpressure-and-overload-protection.md).

Alternative for extreme GA events: pre-split inventory into N counters (sections or buckets) to spread hot-row contention, accepting that one bucket may sell out while another has stock until rebalanced. See [Hotspot and Cross-Shard Operation](../../../02-core-concepts/08-partition-sharding-and-hotspot/04-hotspot-and-cross-shard-operation.md).

## 10. Pressure: bots and scalpers

- Bot detection and challenges at the waiting room entry, not at checkout (that is where capacity is spent).
- Purchase limit per account and per payment instrument, enforced by a conditional count in the order DB, not in the client.
- Admission token bound to account and device signals; one queue position per account.
- Verified fan or pre-registration programs for the hottest shows.
- Tickets bound to the buyer's account (rotating barcodes) reduce resale value.

This is an arms race; the architecture's job is to provide enforcement points and audit logs, not to promise bot-free sales.

## 11. Critical failures

| Failure | Visible result | Recovery |
|---|---|---|
| Inventory primary fails during on-sale | Holds return `RETRY_LATER` for seconds; no seat state guessed (fail-closed) | Failover to synchronous replica (no lost holds); admission paused automatically |
| Read model stale or down | Seat map stale or shows "availability loading"; holds still correct | Rebuild from inventory snapshot |
| Payment provider slow | Orders pile in `PaymentInFlight`; hold grace extension; admission rate drops | Circuit breaker; query on recovery |
| Webhook lost | Order stuck in `PaymentUnknown` | Poller queries provider; reconciliation backstops |
| Ticket issuer down | Order `Confirmed` but no ticket document yet | Event replay; buyer sees "tickets coming" |
| Waiting room overloaded | Static edge page still served; admission continues at reduced rate | Edge capacity planned for peak arrivals |

See [Bulkhead, Circuit Breaker and Graceful Degradation](../../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/02-bulkhead-circuit-breaker-and-graceful-degradation.md).

## 12. Sharding and scale beyond one event

- Shard inventory by `event_id`: every hold is single-shard; ~100,000 events spread evenly.
- A hot event cannot be split across shards without losing single-transaction multi-seat holds; instead give it a dedicated shard (pre-provisioned before the on-sale) and protect it with the waiting room.
- Orders are sharded by `user_id`, so the per-account purchase limit ([section 10](01-ticket-booking-progressive-design-mainline.md#10-pressure-bots-and-scalpers)) is a single-shard conditional count; with `order_id` sharding that check would be cross-shard. Alternatively keep a `(event_id, user_id) → seats bought` limit row in the event's inventory shard and update it in the same transaction as the hold, which also stops one account from holding more than the limit. The hold → order link is the only cross-service step, handled by the saga.

## 13. Trade-offs and where to stop

| Decision | Chosen | Rejected |
|---|---|---|
| Concurrency | Conditional update in the inventory DB | Distributed lock as source of truth; serializable retries |
| Abandonment | Hold with TTL + sweeper + lazy takeover | Indefinite locks; no holds (pay first, seat later gives terrible UX for reserved seating) |
| Payment | Authorize → sold → capture, idempotency key, Pending + query, reconciliation | Blind retry; capture before seat confirmation |
| Read path | Stale-tolerant read model and CDN | Reading the inventory DB |
| Overload | Waiting room admitting by capacity | Auto-scaling the DB at T+0; first-come-fastest-click |
| Failure | Fail-closed on inventory uncertainty | Accepting holds from a cache |

Stop here when one region sells a hot show with zero double sales, every charge resolves to tickets or refund, the core sees bounded load, and fairness is auditable. Dynamic pricing, resale and multi-region writes are in the [Parking Lot](PARKING-LOT.md).

Validation signals: double-sale detector (unique `(event_id, seat_id)` on sold tickets; must be zero), payments without outcome after 1 hour (must be zero), hold latency P99, hold expiry-to-available lag, admission rate vs inventory error rate, sold-out time.
