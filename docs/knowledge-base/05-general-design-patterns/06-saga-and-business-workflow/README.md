# Sagas and Business Workflows

A Saga coordinates a sequence of local transactions. If a later step fails, earlier effects may need new business actions called compensations. Unlike one database transaction, a Saga can expose intermediate states to other requests. See [local transactions, two-phase commit and Sagas](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/03-local-affairs-2pc-and-saga.md).

## Choosing the transaction boundary

A booking needs a seat, payment authorization and a confirmed reservation. If one database owns all facts that must change together, use a local transaction. For a single independent action such as emailing a receipt, a queue and a worker may suffice.

A durable workflow earns its cost when steps cross service boundaries, wait for callbacks, branch, or need compensation. If no intermediate state is acceptable, revisit ownership before splitting the transaction. A workflow engine cannot make independent services commit atomically.

## Participating services and their state

```mermaid
flowchart TD
  A[Booking API] -->|commit reservation and start intent| B[Booking database]
  B -->|relay start intent| W[Workflow]
  W -->|hold, allocate or release| I[Inventory service]
  W -->|authorize or void| P[Payment service]
  W -->|confirm or cancel| A
  W -->|persist progress| H[Workflow history]
```

The [workflow platform](../../04-Infrastructure-Components/08-workflow-and-long-running-task-platforms/README.md) owns timers, pending activities and execution history. The business databases own reservation, inventory and payment facts. History can show that a request was sent without proving what the payment service committed.

| Identifier or field | Purpose |
|---|---|
| `workflow_id`, `booking_id` | Find the execution and the corresponding reservation |
| Definition version and state | Resume the correct steps after a deployment |
| Stable step key | Deduplicate a logical action across attempts |
| Attempt number and timestamps | Trace retries and detect stuck instances |
| Deadline and last error category | Decide whether to wait, retry or escalate |

## From pending reservation to confirmation

1. The API commits a `PENDING` reservation and a durable start intent in the business database. A [reliable publisher](../03-reliable-event-publishing-path/README.md) starts the workflow using the booking ID. A recovery scan can detect missing starts.
2. Inventory creates a time-limited seat hold. The payment service authorizes the amount using a stable step key.
3. Inventory conditionally converts the still-valid hold into an allocation. The booking service verifies the required outcomes and conditionally changes the pending reservation to `CONFIRMED`.
4. The workflow records success and triggers notifications. A failed email does not invalidate a confirmed reservation.

This example requires authorization, not capture, at confirmation. A product that requires captured funds needs an additional payment step and a refund policy.

### What the caller can rely on

Under this API contract, `202 Accepted` means the reservation and recoverable start intent have committed. Return a booking ID for polling or completion notifications. It is not a ticket confirmation.

- `PENDING`, `RUNNING` and `WAITING` identify unfinished work, including timers and callbacks.
- `SUCCEEDED` requires all necessary business facts to have committed.
- `COMPENSATING` means cleanup is underway. `FAILED` or `CANCELLED` describes a settled unsuccessful outcome under the stated cleanup policy.
- `NEEDS_ATTENTION` identifies unresolved effects that require review.

## Compensation and unknown outcomes

| Observed outcome | Next action |
|---|---|
| Authorization declined | Release the hold. There is no authorization to void. |
| Authorization succeeded but confirmation definitively failed | Void the unused authorization and release the hold or reverse the allocation as appropriate. |
| Funds already captured | Follow the refund policy rather than attempting to void a mere authorization. |
| Authorization or confirmation timed out | Look up the outcome by booking or payment key before retrying or compensating. |
| Notification failed after confirmation | Retry the notification independently. |

Compensation is not a database rollback. Define its allowed states, stable key, deadline, retry policy and audit record. Choose the order according to dependencies. A sent message cannot be unsent, and a refund may itself fail. Escalate unresolved effects rather than declaring cleanup complete.

### Races between cancellation and late success

Use the same key, such as `booking_id + payment_authorize`, across retries of one action. A new attempt number is useful for tracing, not deduplication. Give compensation its own key.

If cancellation races with confirmation, the booking service checks the current version and allowed prior state in the same write. A late authorization cannot overwrite `CANCELLED`; it may require a void. If confirmation already committed, apply the confirmed-ticket cancellation policy. See [conditional transitions and reconciliation](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/04-state-machine-compensation-and-reconciliation.md).

## Orchestration versus choreography

**Orchestration** centralizes decisions, waits and compensation. It makes the current step easy to inspect but couples the coordinator to process rules and versions.

**Choreography** lets each service react to a committed event and publish the next fact. For example:

```mermaid
flowchart TD
  A[Reservation created] --> B[Seat held]
  B --> C[Payment authorized]
  C --> D[Seat allocated]
  D --> E[Booking confirmed]
```

This shows only the success path. Independent subscribers work well for notifications and derived views. As the number of branches grows, reconstructing progress across topics becomes harder. A hybrid can orchestrate booking and use events for follow-up work. Assign each transition one owner so a command and an event cannot both initiate it independently.

## Recovery and reconciliation

| Failure | Observable symptom | Recovery |
|---|---|---|
| Start intent not delivered | Old pending reservation | Replay the intent with the same workflow identity |
| Worker crashes after a call | Unknown external outcome | Look up the result; replay only safe steps |
| Dependency unavailable | Repeated failures | Use durable timers and bounded retries, then compensate or escalate |
| Duplicate callback | Repeated state change request | Deduplicate events and guard transitions |
| Compensation fails | Aging `COMPENSATING` state | Retry independently and alert an operator |
| Platform outage | Starts or signals time out | Check durable history before resubmission |
| History and business database disagree | Success without matching facts | Reconcile by business ID and audit the repair |

Check that every confirmed reservation has a valid allocation and the required payment status. Track the oldest instance per state, queue and execution times, retry counts, unknown outcomes, manual reviews and discrepancies. Check worker saturation and throttling by tenant.

### Versioning long-lived instances

Keep compatible workers for existing definitions or migrate instances at a safe state. Retain history, timers and idempotency records through the longest relevant retry and callback windows. Keep large inputs in object storage and save a versioned reference and checksum in the workflow.

## Example applications and interview questions

Use [ticket booking](../../06-case-design/02-specific-application-system/08-ticket-booking/README.md) to practice hold expiry and [payment processing](../../06-case-design/02-specific-application-system/09-payment-processing/README.md) to explore unknown results. Media publishing and data imports also need resumable verification and approval steps.

1. Which invariant spans services? Can a smaller transaction protect it?
2. What distinguishes acceptance, step success and business completion?
3. Which service decides a race between cancellation and confirmation?
4. How does an old workflow resume after deployment?
5. What evidence proves that compensation restored the required business state?
