# When to Use Asynchronous Processing

The prerequisite is a business contract that allows **accept now, complete later**. A queue cannot make an unacceptable intermediate state safe.

## Synchronous and asynchronous responses

| Question | Synchronous | Asynchronous |
|---|---|---|
| What does success mean? | The required work has finished. | A request or fact is durable; more work remains. |
| What if a dependency slows down? | The caller waits. | Backlog and completion delay grow. |
| What happens during a spike? | The dependency sees the burst directly. | A bounded queue can absorb a short burst. |
| Where are failures reported? | In the current interaction, unless the outcome is unknown | Through durable status, notifications or a recovery workflow |
| What must be managed? | Deadlines, cancellation and safe retries | Task state, duplicates, ordering, backlog and replay |

## When deferring work helps

### Work outside the success boundary

Changing an avatar requires a durable profile update and a valid image reference. Search indexing and cache warming can wait. Ask: **If this step takes 30 more seconds, should the original request fail?** If not, consider moving it off the critical path.

### Long-running tasks

Video transcoding, report generation and imports can outlast a reasonable request deadline. Persist the job, return an ID and let a worker execute it. Offer a status endpoint, webhook or push update rather than requiring the original connection to survive.

### Recoverable traffic spikes

A ticket sale creates 100,000 notifications/s while workers handle 20,000/s. Every second of this burst adds 80,000 tasks. While backlog exists, its approximate growth rate is:

$$
\frac{dB}{dt}=\lambda-\mu
$$

Here $\lambda$ is the arrival rate and $\mu$ the processing capacity. The queue needs enough space for the burst and enough time with $\mu > \lambda$ to drain afterward. For a sustained excess, add capacity, combine redundant work or apply rate limiting at admission. Never silently discard required notifications.

### Independent reactions to one fact

Rewards, receipts and analytics can subscribe independently to `OrderCompleted`. If inventory reservation must succeed before the order is accepted, it remains a prerequisite, not a reaction.

### Independent scaling and failure isolation

Image uploads consume bandwidth while review may require GPU time. A durable queue lets each tier scale to its own bottleneck. A review outage need not immediately stop uploads, but storage and delay budgets still bound admission.

## When to keep work synchronous

- **Immediate decision:** authentication and reservation confirmation must not claim success before verification.
- **Immediate dependency:** if the caller needs B now and B requires A, putting a queue between them adds state without removing the wait.
- **Small workload:** a low-traffic internal tool may meet its target with one call. A broker, dead-letter queue and replay tooling add operating costs.
- **Unacceptable intermediate state:** eventual consistency cannot justify reporting a successful transfer before the ledger commits. A pending response needs an explicit contract and recovery path.

## Choosing the synchronous boundary

| Category | Question | Publishing example |
|---|---|---|
| Core facts | What must be durable before success? | Post, author, visibility and outbox row |
| Derived data | Can the result be reconstructed? | Author timeline, follower feeds and search index |
| External effects | Can the action be retried safely or compensated? | Push notifications |

Set a measurable freshness objective for deferred work, such as 99% of eligible feed entries visible within ten seconds.

## Reporting job status

An example response after durable acceptance:

```http
HTTP/1.1 202 Accepted
Location: /jobs/job_123
Retry-After: 2
Content-Type: application/json

{
  "job_id": "job_123",
  "status": "PENDING",
  "submitted_at": "2026-08-13T18:00:00Z"
}
```

This job permits cancellation only before execution:

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> RUNNING
    RUNNING --> SUCCEEDED
    RUNNING --> RETRYING: recoverable failure
    RETRYING --> RUNNING
    RUNNING --> FAILED: Terminal failure
    PENDING --> CANCELLED: Cancel before start
    SUCCEEDED --> [*]
    FAILED --> [*]
    CANCELLED --> [*]
```

Define retention, cancellation, the key used to deduplicate submissions, the result URL and the failure reason.

## Asynchronous processing checklist

- Which work can leave the critical path?
- What is durable when the API responds?
- How long can users wait, and what will they see if the target is missed?
- Can failures be retried or compensated, or do they require review?
- How does the caller discover completion, cancellation or failure?
- Is there spare capacity to drain the backlog?
- Does the workload need a broker, or would a database task table suffice?
