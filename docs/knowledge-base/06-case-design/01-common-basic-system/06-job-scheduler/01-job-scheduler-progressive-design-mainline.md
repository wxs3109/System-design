# Job Scheduler: Progressive design

Trace the scheduler from a single job to a retry after worker failure:

> Pressure or failure → Why the current solution fails → Minimum new mechanism → Guarantee obtained → Cost and boundary

Start with a one-time job. Recurring schedules and on-demand triggers produce new executions but use the same claim, lease and retry rules.

## 1. Minimal system and boundaries

First, we only solve the normal process: the user submits the Job, and the system hands it to the Worker near `runAt`.

```mermaid
flowchart TB
    Client --> API["Job Service"]
    API --> DB[("Job Store")]
    Coordinator --> DB
    Coordinator --> MQ["Message Queue"]
    Worker -->|pull| MQ
```

- Job Service creates and queries jobs idempotently.
- Job Store saves Job and Execution, which is the authoritative state.
- Coordinator determines when Execution should be triggered.
- The message queue (MQ) buffers due work and decouples scheduling and execution.
- A worker runs the task after claiming it.

The core entities are Job, Execution and Attempt:

- One **job** defines a schedule and can produce many executions.
- One **execution** represents a single occurrence and can have many attempts.
- Each **attempt** is one physical run by a worker.

`POST /jobs {schedule, payload, retry_policy}` stores the definition. For immediate or delayed work, create one execution due now or at `runAt`. For cron, materialize each occurrence once with a unique `(jobId, scheduleVersion, scheduledAt)` key so two schedulers cannot create it twice. Keep execution state, current attempt and lease expiry on the execution row. `GET /jobs/{id}/executions` returns the history; `DELETE /jobs/{id}` stops future scheduling and cancels still-scheduled work, not a running effect.

### Create response lost

When the job is submitted but the response is lost, the client retries. The creation request carries `(tenantId, idempotencyKey)`, and the unique database constraint causes repeated requests to return the original Job.

- **Guarantee**: Client retries will not create two jobs.
- **Cost**: Idempotent records need to cover the maximum request retry window.
- **Boundary**: Idempotent creation does not make worker side effects idempotent.

## 2. Discover due tasks

Use a time index in the relational database to find due executions:

```sql
SELECT execution_id, due_at
FROM executions
WHERE status = 'SCHEDULED' AND due_at <= CURRENT_TIMESTAMP
ORDER BY due_at, execution_id
LIMIT :batch_size;
```

`scheduled_at` is the planned time and part of the occurrence's identity. `due_at` is when the scheduler may enqueue it. They are equal unless a job allows a [random offset](01-job-scheduler-progressive-design-mainline.md#84-hotspots-and-data-life-cycle).

A scan returns candidates, not execution rights. Recheck status and due time when writing: a cancellation or another coordinator may have won the race. If the coordinator crashes before commit, a later scan can pick up the same work.

Polling costs database reads and adds scheduling delay. If empty polls dominate or consume too much of the 5 s claim budget, use a sorted set or timing wheel to wake the coordinator. Keep the database authoritative and rescan overdue rows to catch missed wake-ups.

## 3. Close the database-queue gap with an outbox

A coordinator must mark an execution `QUEUED` and publish its ID. Either order leaves a crash window:

- **Database first:** the execution is no longer scheduled, but no worker receives it.
- **Queue first:** a worker can see a message before the execution is eligible. Repeated scans can also publish duplicates.

### Transactional outbox

1. In one database transaction, change a still-due `SCHEDULED` execution to `QUEUED`. Only if that update succeeds, insert a `PENDING` outbox row. Commit both or neither.
2. A relay reads pending rows and publishes each execution ID to the queue.
3. Wait for durable acknowledgment from the broker before marking the row `SENT`.

If the relay crashes after publication but before marking the row, recovery republishes it. The [transactional outbox](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md) makes the intent recoverable at the cost of an extra write and possible redelivery.

## 4. Claim an execution before acknowledging delivery

A message invites a worker to try a claim. It does not grant execution rights. The job service runs this transaction against the authoritative database:

```text
begin transaction
if update_status(execution_id, expected=QUEUED, new=RUNNING) == 1:
    attempt_number = increment_attempt_number(execution_id)
    create_attempt(execution_id, attempt_id, attempt_number)
    set_current_attempt_and_lease(attempt_id, token, expires_at)
    result = CLAIMED(attempt_id, attempt_number, token, expires_at)
else:
    result = NOT_CLAIMED
commit transaction
return result
```

Only one worker can win **per enqueue cycle**. A retry can legitimately create another attempt later. See the [guarded claim query](optional/optional-semantic-implementation-reference.md#2-claim-and-acknowledgment).

| Claim result | Queue acknowledgment | Execute? |
|---|---|---|
| Transaction failed or outcome unknown | Do not acknowledge; allow redelivery | No |
| Committed, zero rows updated | Acknowledge the stale or duplicate delivery | No |
| Committed, one attempt created | Acknowledge after commit | Yes, under the current lease |

The execution row already serializes the claim; a separate lock would add another authority. Acknowledging before the work finishes is safe only if the scheduler can recover a stranded attempt independently of the queue.

An execution can also stay `QUEUED` with no message left, for example when the broker loses it after the outbox row is `SENT`. A periodic job looks for rows that have been `QUEUED` much longer than the normal queue wait. If the row is still `QUEUED`, one transaction updates its `queued_at` and inserts a fresh outbox row. If the old message was only slow, the claim above absorbs the duplicate.

## 5. Lease expiry and bounded retries

A worker can crash immediately after acknowledging the message. To avoid a permanently `RUNNING` execution, the claim transaction stores the attempt ID, a fresh lease token and the expiry together. The worker renews its lease with periodic heartbeats.

The lease reaper scans for expired attempts. It rechecks the state, attempt ID, token and observed expiry against the database clock in a conditional write. If a renewal or another reaper won, the update affects zero rows.

- Retryable failure or lease expiry with attempts remaining: `RUNNING → RETRY_WAIT`.
- Permanent failure or exhausted retry budget: `RUNNING → FAILED`.
- Backoff elapsed: `RETRY_WAIT → QUEUED`, with a fresh outbox row committed in the same transaction.

Retry transient errors such as a temporary dependency outage with capped exponential backoff and random jitter. Invalid payloads fail immediately. When retries run out, keep `FAILED` authoritative and record the execution ID and last error in a [dead-letter queue](../../../02-core-concepts/06-idempotency-retry-and-deduplication/04-dlq-replay-reconciliation-and-verification.md) via the outbox for inspection, not automatic replay.

- **Guarantee**: The task will not permanently stop at `RUNNING` after the Worker loses contact.
- **Cost**: Heartbeat increases writes; fault confirmation needs to wait for the Lease to expire; retrying will amplify the load.
- **Boundary**: Lease expiration does not mean that the old Worker's business code has stopped.

## 6. Fencing stale workers and deduplicating effects

At 12:00:00 A pauses, its lease expires at 12:00:10, and after retry backoff B claims the same execution at 12:00:15. A resumes at 12:00:16. **There is at most one valid lease per execution, not necessarily one running worker.** Both may call the business service. This is separate from deciding whether two different cron occurrences may overlap.

Heartbeat, success and failure reports all carry `attemptId + leaseToken`. The Job Service checks `RUNNING`, the current attempt ID, the matching token and `leaseExpiresAt > database_now` in one conditional write. Even before a replacement arrives, an expired lease cannot be renewed or used to submit a result.

This only protects Scheduler's database state, but cannot undo emails that have been sent, charges that have been deducted, or data that has been written to other services. External side effects also require:

- For a one-time effect, pass the same `executionId` on every attempt. The receiver atomically records it with the effect and returns the prior result on replay.
- For an ordered update, the scheduler assigns each new attempt a higher `attemptNumber` within the same execution. The Job Service checks `attemptId + leaseToken` for lease ownership; the worker sends `attemptNumber` to the receiver to order writes. The receiver remembers the highest number seen for that execution and rejects lower numbers. This fencing check cannot undo an effect accepted before the higher number arrived. See [external side effects](../../../02-core-concepts/06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md).

- **Guarantee**: Old Worker cannot corrupt Scheduler authoritative state.
- **Cost**: Downstream must participate in an idempotent or fencing contract.
- **Boundary**: Scheduler cannot unilaterally provide end-to-end Exactly-once.

## 7. Unified state machine and invariants

```mermaid
stateDiagram-v2
    [*] --> SCHEDULED
SCHEDULED --> QUEUED: Due and outbox committed
SCHEDULED --> CANCELLED: Cancel before enqueue
SCHEDULED --> SKIPPED: Previous run still active and overlap policy is Skip
QUEUED --> QUEUED: Queued too long, fresh outbox row
QUEUED --> RUNNING: Claim with attempt and lease
RUNNING --> SUCCEEDED: Success under valid lease
RUNNING --> RETRY_WAIT: Retryable failure or lease expiry with retries left
RUNNING --> FAILED: Permanent failure or retries exhausted
RETRY_WAIT --> QUEUED: Backoff elapsed and outbox committed
```

`SKIPPED` is a final state used only by recurring jobs; see the [overlap policy](optional/optional-cron-scheduling-semantics.md#4-overlap-policy).

Each transformation has to answer: who executed it, what was revalidated on write, and what side effects must be committed with the transaction.

Core invariants:

1. Accepted tasks will not be silently missed due to ordinary process failures.
2. `SCHEDULED/RETRY_WAIT → QUEUED` and Outbox are submitted in the same transaction.
3. Outbox cannot mark `SENT` before MQ persistence confirmation.
4. Only one claim can succeed per transition from `QUEUED` to `RUNNING`.
5. The claim, attempt and lease commit in one transaction.
6. Only the current Lease can renew the lease or submit the result.
7. All scans re-verify status and version on write.
8. Retries are bounded; external side effects rely on business idempotence or fencing.

The goal is not to eliminate all duplication, but rather that no work is silently lost, duplication is identifiable, and old executors cannot undermine the authoritative state.

## 8. Scaling the scheduler

An Execution will generate scheduling, Outbox, claim, Attempt, Heartbeat and final state writes. Assume that there are a total of $C$ persistent writes in the fixed phase, $H$ Heartbeats during the execution period, and the trigger rate is $R$:

$$
W \approx R(C+H)
$$

Suppose the active jobs generate 100 M executions/day. That is about 1,160/s on average, but an hourly spike of 100,000/s with ten writes each needs 1 M row writes/s. Size the due scans for the spike, not the average. At 1 KB per execution, 30 days of history alone cost about 3 TB before indexes and replicas.

### 8.1 Sharding by transaction boundaries

Keep the job, execution, attempts, leases, outbox and creation deduplication records on one shard. Hashing each table independently would turn a local commit into a cross-shard transaction.

There is no `jobId` when it is created, so the same `(tenantId, idempotencyKey)` must be stably routed to the same Shard; after creation, `jobId` locates the authoritative Shard. Logical Shard is separated from Physical Database.

- **Guarantee**: Core local transactions are retained after sharding.
- **Cost**: Cross-Job queries, online migration and Hot Tenant are more complex.

### 8.2 Finding due work after sharding

Each Shard holds its own `dueAt` and `nextAttemptAt` time index. $N$ Coordinators divide the work and cover $M$ Shards:

- Within each shard, index due work by `(minuteBucket, dueTime, executionId)`. Scan the current bucket up to now plus any overdue buckets not yet drained; never scan the entire history.
- Every Shard eventually has a Scanner.
- Coordinator takes over for a limited time after failure.
- Allow overlapping scans, condition-dependent writes absorb duplication.
- A busy Shard cannot permanently starve other Shards.

Cursor is a performance status, not a correctness fact; loss will at most cause repeated scanning, but cannot cause permanent skipping. Coordinator Ownership only decides who scans and does not grant execution rights to the Worker.

### 8.3 Scaling publishers and consumers

Publish in parallel by shard. Separate urgent and bulk queues, then cap concurrency per tenant. Workers pull only when slots are free, so one tenant’s backlog stays in the queue instead of exhausting the worker pool. Each claim still goes through the authoritative execution shard.

### 8.4 Hotspots and data life cycle

Hashing does not smooth hourly cron spikes. If a job allows a minute of slack, choose a random 0–59 s offset once and store `due_at = scheduled_at + offset` with that occurrence. The scan, its index and the enqueue check all compare `due_at`; otherwise the offset spreads nothing. Measure claim delay from `due_at`, and keep `scheduled_at` in the identity. Never shift jobs that require an exact start time.

Execution, Attempt, and Outbox will continue to grow. Outboxes that have not yet been confirmed, Executions that may still be retried, and data that are still in the idempotent window cannot be cleared in advance; the final state history can be archived to the cold path.

The expanded invariants remain unchanged: state transition and Outbox are still the same transaction; repeated scanning, publishing and consumption are still absorbed by conditional updates and idempotent; capacity optimization cannot turn At-least-once into silent loss.

## 9. Verification and Stopping

Verify at least:

- Terminate processes before and after DB/MQ boundaries.
- Several workers try to claim the same execution.
- Heartbeat and Reaper concurrency.
- The old Worker commits the results after the new Attempt starts.
- A large number of tasks are due at the same time, rather than just a uniform load.
- Hot Tenants coexist with regular Tenants.
- Coordinator, Publisher, MQ Partition or database Shard failure.

Minimally observe the Schedule Delay, Outbox Age, MQ Lag, Worker Claim Latency, Expired Lease and Attempt distributions to locate in which segment the backlog is formed.

Answer these questions from memory:

- Why can an outbox prevent lost work yet publish a message twice?
- Why can't MQ messages directly grant execution rights?
- Which layer do Attempt, Lease and Business Idempotence protect respectively?
- Why should Shard Key be derived from transaction boundaries?
- How can coordinators scan every shard safely even if scans overlap?
- Why can’t more consumers replace an atomic database claim?

Optional: [Cron scheduling semantics](optional/optional-cron-scheduling-semantics.md) and [Scheduler transaction boundaries](optional/optional-semantic-implementation-reference.md). See the [Parking Lot](PARKING-LOT.md) for when to extend the design.
