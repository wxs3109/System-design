# Design a distributed task scheduler

A timer can wake a worker. A reliable scheduler must also preserve accepted work, tolerate redelivery and reject results from workers whose leases have expired.

Start with the assumptions here. Follow the [design walkthrough](01-job-scheduler-progressive-design-mainline.md), then try the [closed-book exercises](02-job-scheduler-review-and-practice.md).

Optional: [Cron scheduling semantics](optional/optional-cron-scheduling-semantics.md) and [Scheduler transaction boundaries](optional/optional-semantic-implementation-reference.md). See the [Parking Lot](PARKING-LOT.md) for when to extend the design.

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Learning contract](#1-learning-contract); [Scope](#2-scope) |
| Estimation | [Peak writes and history](01-job-scheduler-progressive-design-mainline.md#8-scaling-the-scheduler) |
| API and Data Model | [Job operations and execution records](01-job-scheduler-progressive-design-mainline.md#1-minimal-system-and-boundaries) |
| High-Level Architecture | [From submission to result](#4-target-architecture-map) |
| Deep Dive | [Lease expiry](01-job-scheduler-progressive-design-mainline.md#5-lease-expiry-and-bounded-retries); [Stale workers](01-job-scheduler-progressive-design-mainline.md#6-fencing-stale-workers-and-deduplicating-effects) |
| Trade-offs and Extensions | [Polling versus timers](01-job-scheduler-progressive-design-mainline.md#2-discover-due-tasks); [Sharding and isolation](01-job-scheduler-progressive-design-mainline.md#8-scaling-the-scheduler) |

## 1. Learning Contract

| Project | Agreement in this case |
|---|---|
| Core Scenario | The user creates a one-time or recurring Job, or triggers a Job on demand; every occurrence becomes an Execution that follows the same reliable Worker path |
| Core Guarantee | Accepted tasks will not be silently missed due to ordinary process failures; the authoritative state is restored according to At-least-once semantics |
| Scale assumptions | 100 million active tasks, peak 100,000 triggers/second; 99% of ordinary tasks are claimed within 5 seconds after the due time (planned time plus any allowed offset) |
| Real-time boundary | Soft real-time, no commitment to millisecond-level precise triggering |
| Digging deep into problems | Reliable execution; horizontal scaling while maintaining correctness |
| Clearly not researching | DAG, resource orchestration, complete multi-tenant governance, global scheduling platform |

Scale numbers are used to drive architectural reasoning and do not represent a claim to meet targets without stress testing.

### Runnable simulator example

The web app includes a **Job scheduler** example built entirely from existing components. It extends the one-time reliability mainline with bounded recurring and on-demand paths. Open **Load example → Job scheduler**, then run the simulation to inspect four independent workloads:

- one-time scheduled jobs, recurring definitions and on-demand executions through Job Service into the authoritative Job Store;
- periodic recurring-occurrence materialization through Recurring Schedule Clock and Occurrence Materializer;
- periodic due scans through Coordinator, Outbox Publisher, Queue and Workers;
- periodic expired-Lease scans through Lease Reaper.

This is a scaled, executable architecture model rather than a correctness proof. The simulator executes API calls, indexed data access, recurring occurrence materialization, Outbox publication, at-least-once queue delivery, Worker persistence and Scheduler timing. The relational contracts record the Idempotency Key, schedule expression/time zone/version, Misfire and Overlap policies, recurring due index, occurrence uniqueness, Execution trigger kind, Attempt/Lease/Fencing fields and pending-Outbox index.

The recurring clock uses deterministic intervals to exercise the materialization path; it is not a Cron parser or calendar engine. The current runtime also does **not** implement database transaction atomicity, compare-and-set state transitions, persistent row contents, Lease heartbeats, fencing validation or downstream business idempotency. Therefore the example must not be read as proving occurrence uniqueness, no-loss, bounded retry or stale-Worker exclusion; those guarantees still come from the invariants and transaction boundaries derived in this case.

## 2. Scope

Core functions:

- Create a one-time Job using Idempotency Key and specify `runAt`.
- Create a recurring Job with an explicit schedule expression, time zone, schedule version, Misfire policy and Overlap policy.
- Materialize each recurring occurrence as a normal Execution and identify it by `(jobId, scheduleVersion, scheduledAt)`.
- Trigger an existing Job on demand; it enters the same Execution → Attempt → Lease reliability path.
- Query Job and Execution status.
- Give the task to the Worker after it expires.
- Limited retry when Worker fails or loses connection.
- Save success or final failure results.
- Cancel tasks that have not yet been queued.

Out of scope:

- Exactly-once user business side effects.
- A complete Cron parser, every time-zone/DST edge case, and production-grade Misfire/Overlap enforcement.
- DAG, Fan-out/Fan-in, Backfill and Compensation.
- CPU, GPU, region and other resource orchestration.
- Complete RBAC, accounting, auditing, console and disaster recovery runbooks.
- Hard real-time scheduling.

The scheduler decides when a task should run and which attempt is currently valid. A worker runs the task after claiming it. The scheduler cannot undo external side effects that have already occurred.

## 3. Core model

- One **job** defines a schedule and can produce many executions.
- One **execution** represents a single occurrence and can have many attempts.
- Each **attempt** is one physical run by a worker.

| Concept | Meaning |
|---|---|
| Job | User-submitted scheduling definition |
| Execution | A logical execution of Job at a certain planned time |
| Attempt | A physical execution attempt by a Worker |
| Lease | Current Attempt’s limited execution right |
| Outbox | An external send intent submitted with the same transaction as the state transition |

Retry generates a new Attempt and does not generate a new logical Execution. The MQ message only means "you can try to claim", and the real execution right comes from the atomic state transition of the authoritative database.

## 4. Target architecture map

```mermaid
flowchart TB
    Client --> API["Job Service"]
    API --> DB[("Job Store")]

    RecurrenceClock["Recurring Schedule Clock"] --> Materializer["Occurrence Materializer"]
    Materializer -->|Scan due schedules / create Execution| DB

Coordinator -->|Scan due work and retries| DB
Coordinator -->|Status + Outbox| DB
Publisher["Outbox Publisher"] -->|Read PENDING| DB
    Publisher --> MQ["Message Queue"]

    Worker -->|Pull| MQ
Worker -->|Claim, Heartbeat, Result| API

Reaper["Lease Reaper"] -->|Scan expired Lease and stuck QUEUED| DB
```

## 5. Core invariants

1. Accepted tasks cannot be silently missed due to ordinary process failures.
2. Execution enters `QUEUED` and the corresponding Outbox is submitted with the same transaction.
3. Outbox cannot be marked as `SENT` before MQ persistence confirmation.
4. Only one claim can succeed per transition from `QUEUED` to `RUNNING`.
5. The claim, attempt and lease commit in one transaction.
6. Only currently valid `attemptId + leaseToken` can renew the lease or submit the result.
7. A scan returns candidates. Recheck status and version on write.
8. Retries are bounded; one-time effects require downstream deduplication by `executionId`. Fencing separately protects ordered updates.
9. After sharding, the state transition and corresponding Outbox are still submitted in an authoritative Shard.

Work must not disappear silently. Make duplicate attempts identifiable and reject stale results.

## 6. Completion criteria

Check that you can do the following without notes:

- Draw the final architecture from the minimal system in five minutes and explain which pressure each component addresses.
- Track the process of Job from creation through dispatch and claim to final state.
- Explain why an outbox prevents lost publications but permits duplicates.
- Distinguish between Job, Execution, Attempt and Lease.
- Explain who will handle worker disconnection, old worker lateness, and duplication of business side effects.
- Explain why it is not end-to-end Exactly-once.
- Estimate write amplification and compare peak writes with measured database capacity.
- Explain how to cover all Shards after sharding without writing out a full scan loop.
- Give at least three trade-offs and leave a complete Cron calendar engine, Workflow and full production governance outside the correct boundaries.

For a worked failure analysis, see the [design review](REVIEW.md).
