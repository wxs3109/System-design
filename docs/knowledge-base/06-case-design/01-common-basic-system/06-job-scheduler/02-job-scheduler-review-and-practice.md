# Job Scheduler: review and practice

Read the [design walkthrough](01-job-scheduler-progressive-design-mainline.md), then close it and answer from memory.

**Answer checklist:** name the pressure, explain why the design fails, propose the smallest change, state its guarantee and identify its cost or limit.

## 1. Define the contract

Allow five minutes:

1. Describe the core use case in one sentence.
2. Name one reliability guarantee and one outcome the scheduler cannot promise.
3. Distinguish between Job, Execution, Attempt and Lease.
4. Name two exclusions and explain how each would change the design.

Passing criteria: It is clear that this is soft real-time, At-least-once scheduling. This practice follows a one-time job; recurring jobs are also in the design, and each occurrence becomes an execution on the same path. The scheduler does not generally promise end-to-end Exactly-once, nor does it expand into a Workflow or resource orchestration platform.

## 2. Rebuild the minimal system

Time limit is 10 minutes. Only use Client, Job Service, Store, Coordinator, MQ and Worker:

1. Draw the simplest successful request path.
2. Which component holds authoritative state?
3. How does the coordinator find due executions? Why must it recheck each candidate?
4. Does the MQ message express "execution right" or "can try to claim"?
5. Could workers poll the database directly? What pressure justifies adding a queue?

Passing criteria: Each component can be associated with a responsibility or pressure; database condition writes determine the fact that neither scans nor MQ messages can individually grant execution rights.

## 3. Derive the design under pressure

Copy these prompts into your notes. For each one, explain what breaks, the smallest mechanism that fixes it, the guarantee it provides and its cost. Finish the whole exercise before comparing answers.

- [ ] Creation commits but the response is lost.
- [ ] The database commits just before a publisher crash.
- [ ] Queue redelivery reaches several workers.
- [ ] A worker disappears after claiming.
- [ ] The previous worker reports late.

[Compare your answers with the design review](REVIEW.md#pressure-and-response).

## 4. Analyze crash windows

For each crash, identify the durable state, the retry owner, possible loss or duplication and the condition that guards the next write.

1. `SCHEDULED → QUEUED` and Outbox have been submitted, and Publisher crashes before publishing.
2. MQ has confirmed, Outbox has not marked `SENT`, and Publisher crashes.
3. The claim commits, but the broker loses the acknowledgment.
4. A reaper scans a candidate just as a valid heartbeat extends the lease. Which conditional write wins?
5. Worker A's Lease has expired, and Worker B has obtained a new Attempt; A subsequently submitted a successful result.

Check that a pending outbox row survives a crash, a lost broker acknowledgment permits redelivery, and a duplicate cannot claim an already running execution. A renewal or takeover makes the previous observation stale.

## 5. State machine and invariants

Draw the execution state machine from memory. Include cancellation before enqueue, worker failure, lease expiry, retry backoff, retry exhaustion and success. For each transition, name the actor, write preconditions and records that must commit together. Which events can arrive twice?

Write down at least five invariants before [checking the state diagram and invariants](01-job-scheduler-progressive-design-mainline.md#7-unified-state-machine-and-invariants).

## 6. Capacity and expansion

Assuming $R=100{,}000/s$, an Execution will generate $C=5$ persistent writes, and an average of $H=3$ Heartbeats:

1. Use $W \approx R(C+H)$ to estimate the write magnitude. What does it prove and what does it not prove?
2. Why can’t Job, Execution, Attempt/Lease and Outbox have independent Hash?
3. There is no `jobId` when it is created. How can retries with the same Idempotency Key stabilize routing?
4. After sharding, how to ensure that the due tasks of each Shard will eventually be scanned?
5. Why is it safe to allow overlapping scans?
6. Why can’t adding MQ Consumer replace an atomic claim on the authoritative shard?
7. When Schedule Delay, Outbox Age, MQ Lag, and Worker Claim Latency increase respectively, which period of backlog usually points to it?
8. Can Hot Tenant be solved by just adding ordinary Shards?

Passing criteria: The write volume is about $8 \times 10^5/\text{s}$, but the exact number of databases or Shards is not guessed based on this; sharding first keeps transactions co-located; Coordinator Ownership only allocates scan work and does not grant execution rights to Workers.

## 7. Scope decisions

Each question only answers: which kernel mechanism is reused, which contract is changed, whether it is optional, [Parking Lot](PARKING-LOT.md) or an independent case.

1. Run every weekday at 09:00 according to user time zone, and define DST and Misfire.
2. The worker must charge a customer exactly once.
3. Ten thousand untrusted Tenants share the cluster, requiring quota, fairness, auditing and regional disaster recovery.
4. After one task is completed, multiple downstream tasks are triggered and wait for all to be completed.
5. The trigger volume remains the same, but the long task makes Heartbeat the dominant write.

Determine anchor point:

- Cron adds occurrence semantics, but reuses the Execution → Attempt → Lease kernel.
- A single charge requires downstream idempotency or a unique ledger entry. Scheduler fencing alone is insufficient.
- Multi-tenant governance and multi-region will only be reopened after real requirements arise.
- DAG, Fan-out/Fan-in and failure propagation belong to Workflow Engine.
- Investigate downscaling, batching, or splitting the Lease Store only after Heartbeat is measured as the dominant bottleneck.

## 8. Ten-minute closed-book oral walkthrough

1. 1 min: Scenarios, Boundaries, and Core Assurances.
2. 2 minutes: Minimal system and normal flow.
3. 3 minutes: Use faults to derive Outbox, Attempt/Lease, and Fencing in sequence.
4. 2 min: Explain sharding using write amplification and why it is co-located on transaction boundaries.
5. 2 minutes: three trade-offs, one rejected proposal and stopping point.

Any mechanism where the reviewer asks "what happens if I delete this?" should be able to point to the specific failure window.

## 9. Self-assessment

This case ends only when all are satisfied:

- Gradually derive mechanisms from the smallest system instead of directly drawing the final architecture.
- Map at least five invariants to state transitions or transaction boundaries.
- Analyze at least three crash windows, distinguishing between late, duplicate, missed and old writes.
- Estimate magnitudes and point out dominant bottlenecks without creating false accuracy.
- Explain which correctness conclusions cannot be changed after expansion.
- Keep a complete Cron calendar engine, Workflow and complete production management outside the main line. Recurring jobs themselves are in scope.

Use the links to revisit any gaps:

| Gap | Where to go back |
|---|---|
| Job, execution and attempt | [Core model](README.md#3-core-model) |
| Outbox, Claim, Lease or Old Worker | [Outbox](01-job-scheduler-progressive-design-mainline.md#3-close-the-database-queue-gap-with-an-outbox), [claims](01-job-scheduler-progressive-design-mainline.md#4-claim-an-execution-before-acknowledging-delivery), [leases](01-job-scheduler-progressive-design-mainline.md#5-lease-expiry-and-bounded-retries), [fencing](01-job-scheduler-progressive-design-mainline.md#6-fencing-stale-workers-and-deduplicating-effects) and [states](01-job-scheduler-progressive-design-mainline.md#7-unified-state-machine-and-invariants) |
| Sharding, scanning or queue throughput | [Scaling the scheduler](01-job-scheduler-progressive-design-mainline.md#8-scaling-the-scheduler) |
| Continuously adding new product capabilities | [Parking Lot](PARKING-LOT.md) |

If you can explain the design from memory, revisit it only when requirements or measured bottlenecks change.
