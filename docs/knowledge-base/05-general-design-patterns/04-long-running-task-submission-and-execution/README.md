# Long-Running Task Submission and Execution

A report may take ten minutes to generate. Keeping an HTTP connection open ties up resources and leaves the caller guessing after a timeout. Instead, record the operation durably, return its identity, then let a worker produce the report. Keep short, predictable work synchronous when the extra state and recovery machinery are unnecessary.

## Acceptance, identity and ownership

The operation store tracks the caller's request. A [task queue](../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md) delivers work; it does not own the business outcome. The report store owns the result, and a reconciler checks that operation status agrees with it.

- `POST /operations` submits a task with an `Idempotency-Key`.
- `GET /operations/{operation_id}` returns status, progress and result references.
- `POST /operations/{operation_id}:cancel` requests cancellation, not rollback.

Under this contract, `202 Accepted` returns an operation ID and status URL only after durable acceptance. It promises neither a worker start nor a successful report. Webhooks can notify the caller, but polling remains available.

**Retries of the same logical request use the same stable idempotency key.** Scope the key to the tenant, caller and operation type. Atomically associate it with the normalized request and operation ID. Return the existing operation for a matching retry; reject reuse with different parameters. Retain that mapping through the retry window. A new request from the same client needs a new key.

## Preventing task loss after acceptance

Writing an operation and sending a queue message independently leaves a gap: the database can commit just before the dispatcher crashes. Choose a durable way to find pending work.

### Claim work directly from the operation store

Commit the operation in a database transaction. Workers scan an indexed set of eligible records and conditionally claim one under an expiring lease. This keeps the design small if polling and claim traffic fit the database budget.

### Dispatch from a transactional outbox

Commit the operation and dispatch intent in one transaction. A dispatcher uses [reliable event publishing](../03-reliable-event-publishing-path/README.md) to send pending work to a queue and retry unconfirmed sends. This adds buffering and independent worker scaling. Duplicate delivery remains possible.

Neither design relies on a single successful send. A recovery scan must find accepted but undispatched work, expired claims and inconsistent results.

## Execution and visible state

| State | Meaning |
|---|---|
| `Accepted` | Durable intent exists. |
| `Queued` | Dispatch was recorded; execution may not have started. |
| `Running` | A worker claimed an attempt. |
| `Succeeded` | The required result committed and is available under the retention policy. |
| `Failed` | Automatic recovery ended with a defined failure. |
| `CancelRequested` | The request to stop is durable but may still race with completion. |
| `Cancelled` | Execution stopped under the cancellation policy; prior effects may remain. |

In the queue design, a worker receives a message, checks the operation and claims an eligible attempt. It writes the report to an immutable location, then conditionally commits its reference and `Succeeded` in the operation store. Only then does it acknowledge the message. A redelivery can now recognize the terminal state. A late dispatch acknowledgment must not move `Running` back to `Queued`.

Keep messages small: operation ID, tenant ID, task type, input version or reference and trace context. Authorize access to input and output objects, and specify when a completed report expires.

## Worker liveness, ownership and progress

| Signal | What it tells you | What it cannot prove |
|---|---|---|
| Recent heartbeat | A worker recently reported in | The job is advancing |
| Successful lease renewal | The store extended the worker's claim | Useful work was completed |
| New checkpoint or completed row count | Measurable work advanced | The worker still owns the next write |

Record the last progress time and stage separately. Report percentages only when the total work is known. A worker can renew its lease indefinitely while blocked on a dependency; enforce a stall policy and execution deadline.

### Rejecting stale attempts

Lease expiry or queue visibility timeout makes recovery possible, but does not stop the original process. A new claim increments a generation. Guard progress and completion writes with the current state and generation. Require downstream resources to reject obsolete generations where supported.

Use an operation-scoped key for an external effect, not a fresh key per attempt. A conditional status update alone cannot undo an external action. If the outcome is unknown, query the authoritative service before retrying. See [idempotency and retry](../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md).

## Retry and cancellation policies

Retry transient failures with backoff, jitter, an attempt limit and a deadline. Reject invalid input without repeated execution. Pause or escalate prolonged dependency failures. A [dead-letter queue (DLQ)](../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md#acknowledgment-and-redelivery) isolates failed deliveries; it does not determine the operation's business state.

Cancellation is cooperative. Record `CancelRequested`, stop at a safe checkpoint and conditionally record `Cancelled`. Serialize the decision against completion. If the report was already sent, decline cancellation or define a separate compensating action. Never imply that stopping a worker reverses an external effect.

## Capacity, isolation and scheduling

Compare arrival rate with sustainable completion throughput and the oldest acceptable task age. If 120 tasks arrive per second and workers finish 100, the backlog grows by 1,200 tasks per minute. A queue absorbs bursts, not a permanent deficit.

Limit concurrency by database connections, memory and downstream quotas as well as CPU. Separate large imports from interactive reports. Use quotas or weighted scheduling so high-priority work cannot starve other tenants. For timed triggers and placement, see the [Job Scheduler case](../../06-case-design/01-common-basic-system/06-job-scheduler/README.md).

## Recovery and verification

| Failure window | Recovery |
|---|---|
| Response lost during submission | Look up the operation by idempotency key; create it only if absent. |
| Acceptance committed but dispatch stalled | Rediscover pending work and retry dispatch. |
| Duplicate delivery or expired claim | Check terminal state and claim conditionally. |
| Old attempt finishes late | Reject the obsolete generation and clean up unreferenced output. |
| External action completed but status unknown | Reconcile by business key before retrying. |
| Result committed but acknowledgment lost | Recognize completion and acknowledge redelivery. |
| Webhook unavailable | Retry notification independently; allow polling. |
| Successful report unreadable | Distinguish planned expiry from missing output; rebuild or repair. |

Monitor acceptance, queue wait, execution time, retry counts, oldest unfinished task, expired leases, progress stalls and mismatches with business results. Test dispatcher interruption, duplicate delivery and late workers. Rate-limit repair by tenant and time window so recovery does not overwhelm live work.

## Example workloads and interview questions

Use this pattern for transcoding several video renditions, generating reports, importing files or tracking notebook runs. For multiple steps, manual approvals or compensation, consider a [workflow platform](../../04-Infrastructure-Components/08-workflow-and-long-running-task-platforms/README.md) and a [Saga](../06-saga-and-business-workflow/README.md).

1. Why is [asynchronous execution](../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/README.md) worth the extra state?
2. What committed before acceptance, and how does the [publisher](../03-reliable-event-publishing-path/README.md) recover a missed dispatch?
3. Which identity survives retries, and which changes with every attempt?
4. How do you detect a live but stuck worker and prevent late writes?
5. What proves that a completed operation actually produced its result?
