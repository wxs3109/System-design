# Wall Clock, Monotonic Clock and Clock Skew

## Choosing a clock for the task

### Wall Clock

A wall clock reports calendar time, such as `2026-08-13T10:00:00Z`. Use it for:

- Displaying dates and times;
- Audit records;
- Exchanging event timestamps across systems;
- Scheduled tasks.

Clock synchronization can adjust wall time gradually or cause a sudden jump forward or backward.

### Monotonic Clock

A monotonic clock does not go backward within its supported clock domain. Use differences between readings on the same clock for:

- Request duration;
- Time remaining before a local deadline;
- Scheduling lease renewals within one process;
- Performance measurements.

Do not compare raw monotonic readings across machines. Their time origins may differ, and a restart can reset the clock domain.

## Why wall clocks are unreliable for timeouts

Suppose a request starts at 12:00:00. After five seconds, the wall clock is corrected backward by 30 seconds, to 11:59:35. Subtracting the two readings gives negative 25 seconds. Use a monotonic clock for elapsed time instead.

For a cross-service deadline, propagate a remaining budget or an absolute UTC deadline with an allowance for clock skew. At every hop:

1. Reserve network and return budget;
2. Cap the remaining budget at the local limit;
3. Measure elapsed time with the local monotonic clock;
4. Stop when the budget runs out, even if a peer is still waiting.

## How clock skew changes system behavior

- Leases: two workers can disagree on expiry;
- Last-write-wins: an older update can overwrite a newer one;
- Scheduled tasks: triggers may repeat or be skipped;
- Expiry: caches and credentials can expire early or late;
- Tracing: timestamps can make a response appear to precede the request;
- Snowflake-style IDs: clock rollback can cause duplicates or break time ordering.

Use an authoritative lease service and [fencing tokens](../09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md#fencing-stale-workers) rather than trusting the worker’s wall clock.

## Event time, ingestion time and processing time

- **Event time:** when the business event occurred.
- **Ingestion time:** when the platform received the event.
- **Processing time:** when a worker processed it.

A phone uploads a click after two hours offline. Event-time aggregation assigns the click to the original window. Processing-time aggregation is simpler but counts it two hours later. A watermark estimates event-time progress. Define separately how much lateness to accept and whether to correct or backfill closed windows.

## Correct use of timestamps

Use timestamps for display, retention, scheduling, log analysis and part of a sort key. A timestamp alone cannot prove causality, uniquely identify an event, detect every duplicate or fence an expired lease holder. Last-write-wins can discard valid updates when clocks disagree.

## Enforcing an operation deadline across workers

In the [multi-tenant platform](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/08-from-item-to-operation-define-how-to-become-a-run.md#one-operation-multiple-attempts), one operation can span several attempts. To enforce a single deadline across retries:

- Store an absolute `deadline` alongside `submitted_at` when the operation is accepted;
- Count queue time against the original budget. Do not reset the deadline on retry;
- Give each attempt a lease and a fencing token;
- Have each worker convert the remaining budget to a local monotonic deadline;
- Reject superseded tokens at commit even if an old worker believes it still has time.

## Observability considerations

Clock skew is the difference between clock readings at the same instant. Drift is a difference in clock rates that can make skew grow. Monitor both:

- Monitor clock offset and synchronization status;
- Record both wall-clock timestamps and elapsed durations in traces;
- Reconstruct causality using span relationships, not timestamp order alone;
- Alert on clock rollback and jumps;
- Give each scheduled occurrence a stable ID so a clock adjustment cannot trigger its effect twice.
