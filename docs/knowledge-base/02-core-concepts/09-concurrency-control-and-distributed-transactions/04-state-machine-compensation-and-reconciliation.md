# State Machine, Compensation and Reconciliation

A Boolean success flag cannot distinguish a declined payment from an unanswered request. Persist intermediate states so recovery can decide what to do after a timeout or late callback.

## Why do we need a state machine?

A provider can return a definitive result or leave the payment service unsure whether the charge completed:

```mermaid
flowchart LR
  CREATED --> PROCESSING --> SUCCEEDED
  PROCESSING --> FAILED
  PROCESSING --> UNKNOWN
  UNKNOWN --> SUCCEEDED
  UNKNOWN --> FAILED
```

A timeout leaves the outcome unknown. Marking it `FAILED` and offering a new payment can cause a second charge.

For each transition, specify its actor, preconditions and idempotency key. Distinguish terminal and recoverable states. Define how to handle timeouts, late callbacks and illegal transitions.

## Conditional state transition

```sql
UPDATE payments
SET state = 'SUCCEEDED', provider_txn_id = :txn
WHERE payment_id = :payment_id
  AND state IN ('PROCESSING', 'UNKNOWN');
```

Treat this statement as one step in a local transaction. If exactly one row changes, insert balanced ledger entries and a success outbox row, then commit all three changes together. Roll back on error. For zero rows, compare the recorded result with the provider transaction. Guard failure callbacks too, so a late failure cannot overwrite `SUCCEEDED`.

## Designing compensation for each Saga step

Each Saga step defines at least:

| Content | Questions |
|---|---|
| Forward action | Which change does the step commit? |
| Idempotency key | What prevents a retry from repeating the effect? |
| Compensation | Which action restores the invariant after a later failure? |
| Retry policy | Which errors are retried and how often? |
| Terminal failure | Who will handle it after permanent failure? |
| Audit data | What evidence establishes the outcome? |

Compensate in reverse dependency order where possible. A refund or cancellation creates a new record and may not recover every cost.

## Reconciliation after missed events

Even with an outbox, retries and idempotent consumers, records can diverge:

- The external system succeeds but the callback is permanently lost;
- A bug marks an event as processed without applying its effect;
- Manual operations bypass normal processes;
- Two systems restore to different points in time;
- Long-term failure exceeds the message retention period.

Compare independent records at a common cutoff. Queue discrepancies for review or repair and retain evidence of every decision.

| Local record | Comparison source |
|---|---|
| Payment ledger | Provider settlement file |
| Authoritative posts and eligible follow relationships | Timeline and feed entries |
| Object metadata | Stored object inventory |

## Making reconciliation reliable

- Scan incremental windows or shards with stable cursors and checkpoints.
- Make repairs idempotent and rate-limit them to protect live traffic.
- Record discovery time, discrepancy type, repair outcome and manual decisions.
- Support dry runs and verify a sample before enabling automatic repair.

Case: [News Feed Observability and Recovery](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/12-observability-and-recovery.md).

## Payment confirmation and recovery

```mermaid
flowchart TD
    A[Persist intent] --> B[Contact provider]
    B -->|Confirmed| C[Post ledger entry]
    B -->|Declined| D[Record failure]
    B -->|Timeout| E[Mark unknown]
    E --> F[Query or await callback]
    F -->|Confirmed| C
    F -->|Declined| D
    F -->|Unresolved| G[Reconcile and review]
```

Both confirmation paths must share the same idempotent ledger transition. While the outcome is unknown, show a pending status and a query link. Define when reconciliation or manual review takes over and what evidence permits a retry.

## Payment recovery metrics

- Time spent in each state and age of the oldest unfinished operation;
- Counts of operations in `UNKNOWN`, `COMPENSATING` and `MANUAL_REVIEW` where applicable;
- Callback latency, duplicate callbacks and invalid transitions;
- Compensation success rate and number of retries;
- Discrepancy rate, age and repair backlog;
- The difference between the ledger and external settlement amounts.

## The cost of recoverable workflows

State machines, compensation, and reconciliation add table, event, worker, and operational costs, but they turn inevitable partial failures into observable, recoverable business states. For payment, inventory, and customer data platforms, this is more realistic than pursuing one “magic atomic transaction” that covers all systems.
