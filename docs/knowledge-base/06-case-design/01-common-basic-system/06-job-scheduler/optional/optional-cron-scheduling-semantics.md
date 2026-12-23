# Optional: Cron scheduling semantics

Start with the [execution state machine](../01-job-scheduler-progressive-design-mainline.md#7-unified-state-machine-and-invariants). Cron generates occurrences; each one uses the same claim and retry protocol.

## 1. Occurrence Identity

Periodic Job saves Cron expression, time zone and `scheduleVersion`. A scheduled trigger is uniquely identified by the following combination:

```text
(jobId, scheduleVersion, scheduledAt)
```

The unique constraint guarantees that a Coordinator retry or repeated scan will not generate two identical occurrences. Add `scheduleVersion` when modifying the expression to avoid confusion between the old and new plans.

## 2. Time zone and DST

Use the schedule’s explicit time zone rather than the coordinator’s local clock. Define how to handle daylight saving transitions:

- **Spring forward:** skip a nonexistent local time or move it to the next valid instant?
- **Fall back:** run a repeated local time once or twice? If once, choose which offset applies.

Store `scheduledAt` as a UTC instant and retain the time zone and schedule version so the occurrence remains explainable.

## 3. Misfire Policy

When the Scheduler is down or backlogged, multiple scheduled times may be missed. Common strategies:

| Strategy | Behavior | Applicable Scenarios |
|---|---|---|
| Skip | Skip missed occurrences and only calculate the future one | Only care about the latest moment |
| Fire once | Combined into one immediate execution | Refresh and synchronization tasks |
| Catch up | Run several times in order | Every occurrence has business significance |

Catch up must set the maximum number of catch ups and be limited by normal capacity and tenants to avoid traffic peaks during recovery.

## 4. Overlap Policy

When the last Execution has not yet ended:

| Strategy | Behavior | Cost |
|---|---|---|
| Allow | New occurrences are queued normally | The same business status may be modified concurrently |
| Queue | Wait until the previous execution ends before enqueueing | Delay may continue to accumulate |
| Skip | This occurrence enters `SKIPPED` | Explicitly discard a plan execution |

Define overlap per job. Competition between workers for one execution does not decide whether two different occurrences may run together.

## 5. Modify, pause and resume

- Modify Cron: generate new `scheduleVersion`, old version no longer materializes new occurrences.
- Pause: Stop generating new Executions; Executions already `QUEUED/RUNNING` will continue to completion by default.
- Resume: Determine how to handle occurrences during the suspension period based on the Misfire Policy.
- Cancellation: Stop future occurrences; forced termination of a running business requires another set of cooperative cancellation protocols.

## 6. Stopping point

Explain how the scheduler identifies an occurrence, handles daylight saving time, applies misfire and overlap policies, and responds to a schedule change.
