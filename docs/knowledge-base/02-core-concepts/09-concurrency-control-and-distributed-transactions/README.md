# Concurrency Control and Distributed Transactions

This set of concepts solves two different problems:

- **Concurrency control:** when requests change the same fact, what prevents a lost update, double sale or state regression?
- **Distributed transactions:** when an action spans services, what happens if only some steps commit?

Start with the smallest set of changes that must commit together. Do not assume every participating service needs a distributed lock or an atomic commit protocol.

## When coordination matters

Look for competing claims on a seat, balance, username or inventory item. A read followed by an unconditional write is vulnerable to intervening changes. Cross-service workflows also need to distinguish failure from an unknown outcome.

Rebuildable counts, indexes and recommendations can often lag behind the authoritative write.

## Learning sequence

1. [Concurrent Updates and Transaction Isolation](01-concurrent-update-and-isolation-level.md)
2. [Optimistic Locking, Pessimistic Locking and Leases](02-optimistic-lock-pessimistic-lock-and-lease.md)
3. [Local Transactions, Two-Phase Commit and Sagas](03-local-affairs-2pc-and-saga.md)
4. [State Machine, Compensation and Reconciliation](04-state-machine-compensation-and-reconciliation.md)

## Quick selection

| Problem | Mechanism | Reason |
|---|---|---|
| Updating related rows in one database | Local transaction with suitable isolation | Commit together without coordinating multiple services |
| Low-conflict object editing | Version / ETag / CAS | No need to hold long-term locks |
| Hot seat or inventory contention | Conditional updates or short transaction row locks | Atomic decisions at authoritative inventory |
| Long-running exclusive ownership | Renewable lease and fencing token | Permit takeover and reject writes by former holders |
| Cross-service orchestration | State machine + Saga + Outbox | Coordinate local commits and recover partial failures |
| Atomic commit across compatible internal resources | Evaluate 2PC | Prepared participants may block during failure recovery. |
| External payment status is unknown | Idempotent query, callback, reconciliation | A local transaction cannot include a provider charge |

## Case mapping

- [Ticket Reservation](../../06-case-design/02-specific-application-system/08-ticket-booking/README.md): Seat holds, expiry and protection against overselling.
- [Payment System](../../06-case-design/02-specific-application-system/09-payment-processing/README.md): Unknown outcomes, idempotent charges, compensation and reconciliation.
- [News Feed Basic Writing](../../06-case-design/02-specific-application-system/03-news-feed/01-basic-news-feed/03-write-operations-and-sql.md): Unique constraints and idempotency keys.
- [Saving an item definition](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/07-workload-and-item.md#saving-a-definition): ETags, lost-update prevention and immutable versions.

## Interview checklist

1. Which state must never occur, such as two confirmed orders for one seat?
2. Which store owns the fact?
3. Where can writes conflict and how often?
4. Which changes must commit atomically, and which can converge later?
5. How does the caller resolve an unknown result after a timeout?
6. Can compensation restore the invariant? If not, who reconciles the discrepancy?
