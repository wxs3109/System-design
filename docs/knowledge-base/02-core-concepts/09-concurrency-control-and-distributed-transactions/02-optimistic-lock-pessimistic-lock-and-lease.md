# Optimistic Locking, Pessimistic Locking and Leases

## Match the mechanism to contention and duration

Two people want to change the same thing. You can let both begin and check at the end, or you can let only one begin. What is better depends on two questions:

| | How often do they collide? | How long does the work take? | Use |
|---|---|---|---|
| Editing a report | Rarely | Minutes, with a person thinking | **Version check** (optimistic) |
| Selling from one hot row, with several checks | All the time | Milliseconds | **Row lock** (pessimistic) |
| Creating a large export | Sometimes | 20 minutes, on some worker | **Lease** with a number |

## Optimistic locking with versions and ETags

Ana and Ben open the same report. It has version 8.

| Time | |
|---|---|
| 10:00 | Both read version 8 |
| 10:05 | Ana saves "based on version 8". It is still 8, so it becomes 9 |
| 10:07 | Ben saves "based on version 8". It is 9 now. **Refused** |

Ben gets a message: "Somebody has changed this report. Look at the changes." Without the check, his save would have removed Ana's work, and nobody would have noticed.

It is called *optimistic* because you expect that usually nobody else is there. Nobody waits, and nothing is locked while people think. In the database, it is the conditional update that you know:

```sql
UPDATE items
SET definition_version = :new_definition_version, version = version + 1
WHERE item_id = :item_id AND version = 8;
```

In an HTTP API, the version travels as an **ETag**. The server sends it with the report, and the client returns it when it saves:

```http
PUT /items/report-42/definition HTTP/1.1
If-Match: "etag-8"
```

If it does not fit, the server answers `412`. See [Saving an item definition](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/07-workload-and-item.md#saving-a-definition).

Do not solve the conflict by simply sending Ben's text again with version 9. Then the check was for nothing. Read the new state, and join the two changes or ask Ben.

And do not use it where everybody collides. If 100 requests read version 8 of the same row, one wins and 99 begin again. In the next round, one wins and 98 begin again.

## Pessimistic lock

Now 100 buyers want something from the same row, and each needs several checks first. Let them wait in line:

```sql
BEGIN;
SELECT * FROM seats
WHERE show_id = :show_id AND seat_id = :seat_id
FOR UPDATE;

-- the other checks happen here, while nobody else can change the row

UPDATE seats
SET state = 'HELD', hold_id = :hold_id, expires_at = :expires_at
WHERE show_id = :show_id AND seat_id = :seat_id
  AND state = 'AVAILABLE';
COMMIT;
```

`FOR UPDATE` locks the row until the transaction ends. The second buyer waits at this line and then sees the *new* state. Nobody does work for nothing.

But everybody waits. If each transaction holds the lock for 5 ms, at most 200 per second can pass, however many servers you have. So the time inside is precious:

- **Nothing slow inside.** If you call the payment provider there and it takes 2 seconds, only one buyer passes every 2 seconds.
- **Always lock in the same order.** Ana's transaction holds seat 12 and wants 13. Ben's holds 13 and wants 12. Without help, both would wait for ever. This is a **deadlock**. Most databases notice it and stop one of the two, which must begin again. If everybody locks the smaller seat number first, these two cannot block each other.
- **Do not wait without a limit.** After, say, one second, tell the user to try again.

If there is only one simple check, you do not need this. The conditional update from the last lesson does it in one step.

## Leases and renewal

A worker creates a large export, and it takes 20 minutes. A row lock for 20 minutes is out of the question. But two workers should not do the same job, and if a worker dies, another one must take over.

So lend the job for a limited time. This is a **lease**:

| Time | |
|---|---|
| 10:00:00 | Worker A takes the job, valid until 10:01:00 |
| 10:00:20 | A renews it: until 10:01:20 |
| 10:00:40 | A renews it: until 10:01:40 |
| 10:00:45 | A crashes |
| 10:01:40 | The lease ends. Worker B may take the job |

A short lease means that a dead worker is replaced quickly. It also means that a small pause of a healthy worker is enough to lose the job. Renew at a third of the time, so that one failed attempt does no harm.

## Fencing stale workers

Now A did *not* crash. It only paused, and that is the dangerous case:

| Time | A | B |
|---|---|---|
| 10:00:45 | Pauses for two minutes | |
| 10:01:40 | | Takes the job over |
| 10:02:45 | Wakes up, believes that it still has the job, and **saves its progress** | Is working on the same job |

A cannot know that its time is over. Even if it looks at the clock just before saving, it can pause *between* looking and saving.

So the place where the progress is saved must check. Every time the job is lent, it gets a higher number: A has 10, B gets 11. The storage remembers the newest number. A comes with 10 and is refused. This number is called a **fencing token**.

You know this from the [old primary](../07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md#fencing-the-old-primary) after a failover. It is the same idea. For a complete design, see [Operation and Job Scheduling](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/02-business-domain-design/05-operation-and-job-scheduling-domain.md#scheduling-and-admission).

## What a distributed lock can protect

A **distributed lock** is a lock in a system that all servers can reach. It is usually a lease, so it can end while you still work. So ask: *what happens if two servers have the lock at the same time?* Deleting old temporary files twice does no harm. Charging a customer twice does.

A lock saves work. It does not guard money or stock. For these, use what the database checks itself: a unique key, a condition, a fencing token.

## Choosing a concurrency mechanism

| Situation | Choose | And if you lose? |
|---|---|---|
| Two people edit a report | Version check | Show the difference, and let them join it |
| Many people want one seat | Conditional update | "Already taken" |
| Several checks on one hot row | Short row lock | Wait a little, then "try again" |
| A job of 20 minutes | Lease and fencing token | The old worker's result is refused |
| Cleaning up at night | Distributed lock | Do nothing. Twice does no harm |
| Charging a card | Fixed request number, state in the database | Ask for the result. See the [next lessons](04-state-machine-compensation-and-reconciliation.md) |

## Interview Checklist

- How often do two really collide, and how long does the work take?
- What does the loser see?
- Does anything slow happen while a lock is held?
- What happens if somebody wakes up after their lease has ended?
- If the lock system fails: is the rule still safe?
