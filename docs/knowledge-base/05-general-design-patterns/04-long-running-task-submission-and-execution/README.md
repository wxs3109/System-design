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

Lease expiry or queue visibility timeout makes recovery possible, but does not stop the original process. A new claim increments a generation. Guard progress and completion writes with the current state and generation. Check in the same update that the lease has not expired, using the database clock: a worker whose lease has run out must be refused even if no other worker has claimed the job yet. Require downstream resources to reject obsolete generations where supported.

Use an operation-scoped key for an external effect, not a fresh key per attempt. A conditional status update alone cannot undo an external action. If the outcome is unknown, query the authoritative service before retrying. See [idempotency and retry](../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md).

## Retry and cancellation policies

Retry transient failures with backoff, jitter, an attempt limit and a deadline. Reject invalid input without repeated execution. Pause or escalate prolonged dependency failures. A [dead-letter queue (DLQ)](../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md#acknowledgment-and-redelivery) isolates failed deliveries; it does not determine the operation's business state.

Cancellation is cooperative. Record `CancelRequested`, stop at a safe checkpoint and conditionally record `Cancelled`. Serialize the decision against completion. If the report was already sent, decline cancellation or define a separate compensating action. Never imply that stopping a worker reverses an external effect.

## Capacity, isolation and scheduling

Compare arrival rate with sustainable completion throughput and the oldest acceptable task age. If 120 tasks arrive per second and workers finish 100, the backlog grows by 1,200 tasks per minute. A queue absorbs bursts, not a permanent deficit.

Limit concurrency by database connections, memory and downstream quotas as well as CPU. Separate large imports from interactive reports. Use quotas or weighted scheduling so high-priority work cannot starve other tenants. For timed triggers and placement, see the [Job Scheduler case](../../06-case-design/01-common-basic-system/06-job-scheduler/README.md).

## Finding work that is due

So far a task could start as soon as it was accepted. Some work has a later start time. A parcel locker company must release a locker 48 hours after delivery if nobody collects the parcel, and it tests every locker each Monday at 06:00. How does the system notice that a time has come?

### An index on the due time

Store each planned run as a row with a status and a due time:

```sql
SELECT run_id FROM runs
WHERE status = 'WAITING' AND due_at <= CURRENT_TIMESTAMP
ORDER BY due_at, run_id
LIMIT 200;
```

With an index on `(status, due_at, run_id)`, the scan starts at the oldest waiting run and stops at the current time. Ten million runs planned for next week cost it nothing.

The scan returns candidates, not ownership. The scheduler claims each run with a conditional update from `WAITING` to `QUEUED`. If the parcel was collected and the run cancelled a moment earlier, the update changes no row. In the same transaction it writes the message for the workers to an [outbox](README.md#dispatch-from-a-transactional-outbox), so a crash cannot lose a claimed run. Claim in small batches to keep transactions short.

In a small system, workers can run this scan themselves and [claim runs under a lease](README.md#claim-work-directly-from-the-operation-store), without a queue.

### Several schedulers without fighting

Suppose 24,000 locker tests are due at 06:00, and one scheduler claims 200 runs in 50 ms. That is 4,000 per second, so the last test is claimed after 6 seconds. If several schedulers run the same query, they pick the same oldest rows and most of their updates fail.

(A very large system can also put the due *minute* first, as a **time bucket**: schedulers then read only the buckets of the current and earlier minutes. The index above gives the same effect with less work.)

Give each run a fixed shard number, for example a hash of its ID modulo 8, and put it first in the index: `(shard, status, due_at, run_id)`. Four schedulers each scan two shards. With an even split and a database that can handle 16,000 claims per second, the work takes 1.5 seconds.

Each scheduler holds its shards under a lease. If it stops, the lease expires and another takes over. For a short time two may scan the same shard. That wastes some work but is still safe, because the conditional update decides who owns a run.

If the tests need not start exactly at 06:00, spread their due times over several minutes to remove the peak.

### The other option: a delayed queue

Some queues can hide a message until a given delay has passed. This is a good fit for short, fixed waits such as "retry in 30 seconds": no scan is needed. Check what it lacks:

- **Cancel or change.** Often you cannot find and remove one waiting message. When it arrives, the worker must check the run's current status and due time, and ignore it if it is outdated.
- **Far future.** Many queues limit the delay or how long a message is kept.

You can combine them: keep every run in the table, and move it to the delayed queue only when it is due within the next few minutes.

### Lateness and catching up

*Lateness* is the actual start time minus `due_at`. Measure it at p95 or p99, use the database clock to decide what is due, and alert on the oldest waiting run.

After a 20-minute outage, nothing is lost: the same query finds all overdue runs. Limit the catch-up speed so the backlog does not overload the workers. Decide per job what a late run means:

- Run it anyway: a locker must be released even if late.
- Skip it if it is too old: a reminder for yesterday helps nobody.
- Run only the latest: after four missed 5-minute checks, one check is enough.

### Recurring jobs

Keep the rule ("each Monday at 06:00") in a job row, and create one run row for each planned time. A unique key on `(job_id, scheduled_for)` means that two schedulers creating the same Monday run produce only one row. Create the next run in the transaction that claims the current one, and have a periodic check add any that are missing.

Calculate the next time from the planned time, not from when the last run finished; otherwise a weekly job slowly drifts. Store the time zone with the rule, and decide what happens when a local time is skipped or repeated because clocks change.

The unique key prevents a second *run*, not a second *attempt*. A retry after a crash can repeat the work, so pass the same run ID on every attempt and let the receiver recognise it.

### When this is too much

For a few jobs, one scheduler and one table with the index are enough. Add shards when measured lateness, not the number of stored runs, breaks the target.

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
