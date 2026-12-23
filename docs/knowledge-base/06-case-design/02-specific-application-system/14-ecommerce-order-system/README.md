# Designing an e-commerce order system

## Case portrait

| Dimensions | Focus |
|---|---|
| Primary Archetype | Long-running Business Workflow |
| Core invariants | Apply each inventory change and charge at most once. Trace an order through reservations, payment and fulfillment. |
| Quality attribute priority | Workflow Correctness → Availability → Auditability |
| Traffic / Data Shape | Read more and write less, Flash Sale Hotspot, multiple SKU Order, external Payment / Warehouse / Carrier |
| Failure strategy | Allow stale catalog reads, but fail closed on uncertain inventory. Keep unknown payment outcomes pending and reconcile them. |
| Security Boundary | Account Takeover, Payment Data, PII, Coupon Abuse, Bot, Seller / Tenant Isolation |
| Key Patterns | Inventory Reservation, Order State Machine, Idempotency, Outbox, Saga, Compensation, Reconciliation |

## Functional boundaries

- Browse products, add to cart, checkout, reserve inventory, pay, ship, cancel and refund.
- Supports one Order containing multiple SKUs; Marketplace split orders, complex promotions and cross-border tax as subsequent expansions.
- Catalog search and recommendation are only external reading dependencies. The main line of this case focuses on Checkout, Inventory, Payment and Fulfillment.

## Service targets and sizing assumptions

- Normal Checkout P99 < 2 seconds to enter explicit Confirmed / Pending / Rejected state; does not wait for full fulfillment to end.
- Any retry cannot re-create Order or fund effects; Inventory Reservation uses conditional writing to prevent unwarranted overselling.
- Permit minute-old catalog reads. Verify the price at checkout and reject checkout if inventory cannot be confirmed.
- Order, Payment and Inventory Events are confirmed to meet RPO < 1 minute; Saga long-term Pending is detected by Reconciliation.

## End-to-end request flow

1. The shopper adds products and quantities to a cart.
2. On checkout, bind a stable idempotency key to a snapshot of prices, discounts, quantities and addresses.
3. Reserve each SKU for a limited time. For an all-or-nothing order, release earlier reservations if any item fails.
4. Create a pending order and request payment. If the outcome is unknown, query the original attempt before retrying.
5. Verify payment and conditionally convert all reservations to sales. If a reservation expired, reacquire inventory or compensate the payment. Confirm the order and publish a fulfillment event only once both conditions hold.
6. The warehouse picks, packs and ships the order. Carrier updates advance shipment state.
7. Handle cancellations, shortages, payment failures and returns through explicit transitions and idempotent compensating actions.

## Core topics

- Fact boundaries for Product, SKU, Price, Cart, Reservation, Order, Payment, Fulfillment and Shipment.
- Price Snapshot, Inventory Reservation, TTL, Overselling and Flash Sale Waiting Room.
- Checkout / Payment Idempotency, Unknown Outcome and Duplicate Callback.
- Order State Machine, Saga, Compensation, Partial Fulfillment and Partial Refund.
- Outbox, Event Ordering, Downstream Retry, DLQ and Reconciliation.
- Isolation of Catalog Cache, Search, Recommendation and core transaction links.

## Essential data and ownership

| Data | Source of Truth | Consistency Focus |
|---|---|---|
| Product/SKU | Catalog Store | Allow caching and bounded staleness |
| Price Snapshot | Checkout / Order Store | After placing an order, it cannot be silently changed by the Catalog |
| Inventory / Reservation | Inventory Store | Conditional Update, Prevent Overselling |
| Order | Order Store | Valid state transitions, Idempotency |
| Payment | Payment Processing System | Unknown Outcome, Reconciliation |
| Fulfillment / Shipment | Warehouse / Shipping Store | External Event Ordering and Status Mapping |

## Key trade-offs

- Synchronous waiting for Inventory, Payment and Warehouse will extend Latency and amplify failures; asynchronous Workflow will introduce Pending State and compensation.
- Doing global transactions for all SKUs is difficult to scale; Reservation + Saga is more practical, but requires clear Partial Failure.
- A live price lookup on every browse request reduces availability. Record an auditable price snapshot at checkout instead.
- Longer Reservation TTL improves payment completion rates, but also reduces inventory utilization and increases malicious occupation.

## Interview questions

- Only two of the three SKUs of an Order are successfully reserved. Should the entire order be failed, a partial order placed, or the order split?
- When Payment is successful but Inventory Reservation has expired, who is responsible for enquiry, refund and reconciliation?
- How to protect a small number of popular SKUs in Flash Sale without affecting normal catalog traffic?

## Design exercises in order

1. Catalog, Cart, Checkout and Price Snapshot;
2. Inventory, Reservation, Hotspot and Waiting Room;
3. Order, Payment, Idempotency and Unknown Outcome;
4. Saga, Fulfillment, Cancellation, Return and Partial Refund;
5. Reconciliation, Audit, Disaster Recovery and Multi-region.
