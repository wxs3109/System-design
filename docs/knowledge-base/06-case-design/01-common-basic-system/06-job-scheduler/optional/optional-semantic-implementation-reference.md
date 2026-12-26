# Optional: scheduler transaction boundaries

Here are the statements behind the design, for one run. Each of them checks the old status. So it does not matter if two programs do the same thing at the same time.

## The life of run 9001

```mermaid
stateDiagram-v2
    [*] --> WAITING
    WAITING --> QUEUED: the scheduler sent it
    QUEUED --> RUNNING: a worker took it
    WAITING --> RUNNING: a worker was faster
    RUNNING --> DONE
    RUNNING --> WAITING: failed or time over, try later
    RUNNING --> FAILED: last try
```

## The statements

```sql
-- scheduler: which runs are due?
SELECT id FROM runs WHERE part = 3 AND status = 'WAITING' AND due_at <= now() ORDER BY due_at LIMIT 200;

-- scheduler: after the queue said "I have it"
UPDATE runs SET status = 'QUEUED', queued_at = now() WHERE id = 9001 AND status = 'WAITING';

-- worker: may I?   (one row changed = yes)
UPDATE runs SET status = 'RUNNING', try = try + 1, until = now() + interval '2 minutes'
WHERE id = 9001 AND status IN ('WAITING', 'QUEUED');

-- worker, try 1: I am still working
UPDATE runs SET until = now() + interval '2 minutes' WHERE id = 9001 AND try = 1 AND status = 'RUNNING';

-- worker, try 1: finished
UPDATE runs SET status = 'DONE' WHERE id = 9001 AND try = 1 AND status = 'RUNNING';

-- scheduler: the time is over, give it back
UPDATE runs SET status = 'WAITING', due_at = now() + interval '1 minute'
WHERE id = 9001 AND status = 'RUNNING' AND until < now();
```

Look at the second one. The worker can be so fast that the run is `RUNNING` before the scheduler writes `QUEUED`. Because of `AND status = 'WAITING'`, nothing bad happens: the update changes no row.

And look at `now()`. It is always the clock of the **database**. The clocks of 200 workers are never exactly the same.
