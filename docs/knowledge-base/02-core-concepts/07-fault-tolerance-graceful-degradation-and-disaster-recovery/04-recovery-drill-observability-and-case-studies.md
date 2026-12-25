# Recovery Drills, Observability and Case Studies

## Regional failover for a single-primary database

It is 20:00 on a Friday, and the region of the ticket shop is gone. In the second region, there is a copy of the database that was 2 seconds behind. First make sure that it really is the region. If only one zone failed, the other zones of the same region can carry on, and that is much simpler.

| Step | Why in this order |
|---|---|
| 1. One person leads. Stop all other changes | Two people repairing at once make it worse |
| 2. **Fence the old primary,** and check it. Without proof, do not continue | It could come back and sell seats |
| 3. **Look at what the copy has.** How much is missing? | After the switch, it is harder to say. If more is missing than the RPO allows, a responsible person must decide |
| 4. Make the copy the primary. Sales stay closed | Only now can there be only one |
| 5. **Compare** orders with the payment provider | Otherwise the missing seats are sold a second time. See below |
| 6. Test a few real orders, then open step by step | Better 1% of the users see a problem than all |
| 7. Start the workers, with a limit | They have a backlog, and buyers need the same database |
| 8. Rebuild caches and lists | They come from the data, so the data comes first |

Step 5: with 100 orders per second and 2 seconds of missing data, up to 200 customers may have paid without an order in the new primary. The provider's list has their payments, with show and seat. Keep these seats off sale until each case is clear.

Do not switch back as soon as the old region returns. Its database is now the one that is behind. Copy the new data there first, and plan the way back for a quiet hour.

## Recovery drill and fault injection

All this is only a plan until somebody has done it. A **recovery drill** causes the failure on purpose.

### Failures to rehearse

Begin with the small ones and go up:

| Cause this | Check this |
|---|---|
| Stop one server | Do users notice anything? |
| Make recommendations slow, 5 s | Can people still buy? Does the breaker open? |
| Pause the primary for 40 s | Is there ever more than one primary? |
| Restore last night's backup, plus the log | Are all orders there? How long did it take? |
| Replay the dead-letter queue | Does anything happen twice? |
| Move to the second region | Do we meet RPO and RTO? |

"Slow" belongs on the list, not only "off". It is the more common failure, and the less tested one.

### Limiting the impact of a drill

Write down before you begin:

- **What we expect:** "Buying stays below 1 s while recommendations are slow."
- **Where:** a test environment first, later a small part of production.
- **When we stop:** "If more than 1% of the orders fail."
- **How we go back:** one command, tested before.

Afterwards, compare the *result*, not the green lamps. Do the orders match the payments? How many minutes did each step take? Could somebody do it who has only the written instructions? In an emergency, the person who built it may be asleep.

A drill that finds a problem was a success. The ticket shop planned 10 minutes for starting the servers and measured 35, because a password had expired. So the recovery takes 65 minutes and not 40, and the target was 60. Better to learn this on a Tuesday morning than on that Friday.

## From alerts to recovery actions

An alarm should tell somebody what to *do*. Compare the two:

- "CPU is at 85%." So what? Perhaps everything is fine.
- "For 5 minutes, 4% of the orders have failed. Normal is 0.1%." Customers are affected. Act now.

So wake people for what users feel, and use the other numbers to find the reason:

| Users feel | Look at | First action |
|---|---|---|
| Orders fail | Errors and time per service that we call. Breaker open? | Switch to the fallback, or undo the last release |
| Everything is slow | Busy workers, length of the queues | Refuse less important work |
| New posts appear late | Age of the oldest task, not only the number | Is a worker or a shard down? Then catch up with a limit |

A few alarms have to come *before* users feel anything, because afterwards it is too late: the last good backup is older than planned, the copy is further behind than the RPO allows, the last test restore failed.

See [News Feed: Observability and Recovery](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/12-observability-and-recovery.md) for a complete example.

## Recovery decisions by failure type

Three failures in the ticket shop, and three different answers:

- **Recommendations are down: go on without them.** After 100 ms, the page shows popular concerts. Nobody has to get up at night.
- **The primary for the seats is gone: stop selling.** Fence it, check the data of the copy, and only then continue.
- **A table was deleted: do not switch to a copy.** The table is missing there, too. Restore it from the backup and the log.

The first question is always the same: is a *feature* missing, is the *owner of the data* missing, or is the *data* itself wrong?

## Acceptance Checklist

- Does the plan say who leads, and in which order things happen?
- When was the last drill? Which numbers did we measure?
- After recovery, do we compare the data or only look at the servers?
- Does each alarm say what to do?
- Can somebody follow the instructions alone, with the access rights that they have at night?
