# Scaling and Recovering Stateful Services

Some services cannot give their state away, because holding it is their job: databases, queues, or a worker that counts in memory. A replacement cannot simply start. It must first get the state. And the old owner may still be running, so the replacement must make sure that nobody accepts the old owner's results any more.

## When state belongs with a worker

A game shows live scores. There are 100,000 events per second, and each one changes a score. If every event read and wrote a remote store, each would pay a round trip, and two servers could overwrite each other's results.

So give each match to *one* of five workers, which keeps the score in memory. All events of match 7 go to worker 2, in order. Worker 2 has many matches, with 20,000 events per second in total. That is fast, and there is nobody to conflict with.

The price is this lesson: one very popular match can overload its worker, and somebody must take over if worker 2 dies.

## Partition metadata

To take over, others must know:

| Question | Record |
|---|---|
| Who owns match 7? | Owner of each partition |
| Since when, or is it already somebody else? | Ownership number (fencing token) |
| What was the state? | Last **snapshot**, a saved copy of the scores in this partition |
| What happened after it? | Durable **log** of events, and the number of the last event in the snapshot |

## What replication protects

A second copy on another machine makes the takeover faster. But a copy repeats everything, mistakes included. If a program deletes all scores, the copy deletes them too. **Replication protects against a lost machine, a backup against a wrong command.** You need both.

If the copy is updated with a delay, the last changes can be missing after the takeover. [Replication](../03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md) explains the choice.

## Recovery protocol

Worker 2 stops answering. Worker 5 takes over:

1. **Wait until the ownership has expired.** One missed signal is not proof. Worker 2 may only be slow.
2. **Get a higher ownership number** and register it where results are saved. That store checks the number with every write, so from now on it refuses worker 2.
3. **Load the last snapshot.**
4. **Replay the log** from the next event. The snapshot says: "Everything up to event 500 is included." So begin with 501. Beginning with 500 would count one goal twice.
5. **Show scores again** when the end of the log is reached. Before that, they would be old.

How long does it take? In the worst case the snapshot is five minutes old, and worker 2's events arrive at 20,000 per second. So $300\times20{,}000=6$ million events are waiting. Steps 1 to 3 take 30 seconds, and another 0.6 million arrive. Next to its own work, worker 5 can replay 120,000 per second, but 20,000 new ones still arrive meanwhile:

$$
\frac{6{,}600{,}000}{120{,}000-20{,}000}=66\text{ seconds}
$$

Together, the scores stand still for 96 seconds. With a snapshot every minute, the replay takes only 18 seconds, so 48 in total, but five times as many snapshots must be written. Choose the interval from the time that you may be down. Then test it, because recovery is the part that nobody sees until it fails.

## Job scheduler: safe execution attempts

A job scheduler has the same problem in another form. Its workers run reports that take 20 minutes. A worker gets the job for a limited time, a **lease**, and saves its progress every minute. If it goes silent, the lease ends, and a second worker continues from the last saved progress, with a higher number. The result is accepted only with the highest number, because the first worker may still be running.

## Control plane and data plane

Large platforms separate two kinds of work. The **control plane** decides who owns what, and starts and stops workers. The **data plane** handles the events themselves. If the control plane fails for a short time, the running workers can continue, because they do not ask it for each event. See [Platform Infrastructure](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/05-infrastructure.md).
