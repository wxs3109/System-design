# Capacity and compute units

Capacity defines a logical compute budget shared by Workspaces. It is neither a CPU core nor a dedicated cluster. The Capacity manager reserves budget for an Operation. The runtime allocates physical CPU, memory and I/O to each Attempt.

## Comparing compute usage across Workloads

Use a versioned metering rule for each Workload. Convert measured resources into compute unit seconds (CU-seconds) rather than adding unrelated units directly.

| Workload | Example inputs to the rule |
|---|---|
| Pipeline | CPU time, memory duration and I/O |
| SQL query | CPU time, memory duration and bytes scanned |
| Notebook | Worker size and elapsed time |
| BI query | CPU time, memory duration and query time |

## Capacity and Workspace assignment

- **Capacity A: 64 CU shared among three Workspaces**
  - Sales runs interactive reports.
  - Finance refreshes a model.
  - Marketing ingests files.

All three draw on a total of 64 CU, not 64 CU each. Reassignment affects new runs, not stored data or already pinned Operations.

## Separate scheduling classes

| Class | Example | Scheduling objective |
|---|---|---|
| Interactive | SQL query or Report | Decide quickly and honor the deadline. |
| Background | Pipeline, Notebook or refresh | Queue durably and prevent starvation. |
| System | Cancellation, recovery and revocation | Reserve enough resources to make progress under overload. |

A single FIFO queue can leave report viewers waiting behind hours of batch work.

## Admission and dispatch

Deduplicate the submission and resolve dependencies first. Check Capacity status, recent usage, debt, per-class budget, concurrency, request size and deadline.

```mermaid
flowchart TB
    A{Admission} -->|ADMIT| Q[Reserve and enqueue]
    A -->|DELAY| W[Wait with backoff]
    W -->|before deadline| A
    A -->|THROTTLE| T[Lower concurrency or rate]
    T -->|reassess| A
    A -->|REJECT| R[Fail with reason]
```

`DELAY` postpones a request without changing its resource profile. `THROTTLE` imposes a lower rate or concurrency limit. In this design the scheduler reapplies for admission under that limit before dispatch. Stop waiting at the deadline. `REJECT` is terminal for the current request, for example when Capacity is disabled.

Workers report actual usage to the meter. A bad estimate may create debt or trigger a hard limit; it must not replace the measured ledger entry.

## Budget over time

For a Capacity of $C$ compute units over $T$ seconds, the budget in CU-seconds is:

$$
Budget = C \times T
$$

For example, 64 CU over 60 seconds provides:

$$
64 \times 60 = 3840 \text{ CU-seconds}
$$

A short burst can consume future budget. Track that debt and reduce subsequent concurrency until it is repaid.

## Fair scheduling and retries

1. Reserve system capacity. Divide the rest between interactive and background work, allowing idle shares to be borrowed.
2. Schedule fairly by Workload and Workspace within each class. Limit memory and scanned bytes per query.
3. On dispatch the scheduler issues a lease for one Attempt. On expiry, fence the old writer, check for a prior commit and request a fresh reservation if needed.
4. Retry only within the deadline and retry budget. Make effects idempotent or use a transactional commit.

## Signals to monitor

- CU utilization and debt, broken down by class.
- Queue depth, oldest waiting age and counts for all four admission decisions.
- Top consumers from tenant-scoped usage records.
- Lease expirations, retries, interactive p99 latency and background completion delay.
