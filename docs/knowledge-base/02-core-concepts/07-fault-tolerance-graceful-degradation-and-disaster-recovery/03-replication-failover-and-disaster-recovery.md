# Replication, Failover and Disaster Recovery

## Failover and split brain

The ticket shop has one database that takes the orders, the **primary** A, and a copy B. If A fails, B takes over. This is called **failover**. The dangerous part is not starting B. It is A:

| Time | A | B |
|---|---|---|
| 20:00:00 | Stops for 40 s (a long pause, not a crash) | |
| 20:00:30 | | Nobody has heard from A for 30 s. B becomes the primary |
| 20:00:35 | | Sells seat 12 to Ana |
| 20:00:40 | Wakes up. It does not know what happened | |
| 20:00:41 | Sells seat 12 to Ben | |

Two primaries at the same time are called a **split brain**. No clock and no timeout prevents it, because A was not dead. It only looked dead.

How long should you wait before B takes over? If pauses of 10 seconds happen every week, a limit of 5 seconds causes a needless failover every week. A limit of 10 minutes means 10 minutes without sales. Choose a value above the normal pauses, and make sure that a mistake does no harm.

### Fencing the old primary

**Fencing** means that A *cannot* write any more, whatever it believes. There are two common ways:

- **The storage refuses.** If A and B write to the same storage, each primary gets a number. A had 7, B gets 8. The storage knows the newest number, so when A comes with 7, it is refused.
- **A is really stopped.** If A writes to its own disk, nobody there checks a number. Then switch A off, *and check that it stays off*.

If you cannot be sure that A can no longer write, do not start B. A pause in sales is annoying. Two owners of seat 12 are worse.

### The trade-off between synchronous and asynchronous replication

What does B know when it takes over?

| A confirms an order | If A is lost | Cost |
|---|---|---|
| After B has saved it, too | B has every confirmed order | Each order waits for B. If B is gone, orders stop |
| At once, and B follows later | The newest orders may be missing on B | Nobody waits for B |

Suppose B is 3 seconds behind *at the moment of the failure*, and 200 orders arrive per second. Then up to 600 customers have a confirmation for a ticket that B has never heard of. For a list of recommendations this would not matter. You could calculate it again.

## RPO and RTO

"We need good disaster recovery" is not a requirement. Two numbers are. Look at one bad afternoon:

| Time | What happened |
|---|---|
| 13:55 | The last data that was copied to the other region |
| 14:00 | The region fails |
| 14:40 | The shop sells again in the other region |

Five minutes of data are lost, and the shop was closed for 40 minutes.

- **RPO** (recovery point objective) says how much data you may lose, as a time. It looks *back* from the failure.
- **RTO** (recovery time objective) says how long you may be down. It looks *forward* from the failure.

With an RPO of 10 minutes and an RTO of 60 minutes, this afternoon was within the limits.

**Check the RPO against your copies.** One backup every night at 2:00 means that you can lose almost 24 hours. No fast restore can change that. For an RPO of 10 minutes, the changes must leave the region at least every few minutes.

**Check the RTO by adding up all steps:**

| Step | Minutes |
|---|---:|
| Notice the failure | 5 |
| Decide to switch | 10 |
| Restore 600 GB at 200 MB/s | 50 |
| Check the data, switch the traffic | 15 |
| Together | **80** |

This plan misses an RTO of 60 minutes. The restore is the largest part. A copy that is already running in the other region would remove it.

Not all data needs the same numbers. In a news feed, posts cannot be calculated again, so they come first. The finished feeds can be rebuilt from posts and followers. See [News Feed: regional failover](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/13-migration-disaster-recovery-and-acceptance-from-07-to-08.md#regional-failover-sequence).

## Replication, backup and reconciliation

At 10:00:00, an administrator wants to empty a test table and is connected to the wrong system. The table `orders` is gone. At 10:00:01, it is gone on both copies as well. They did their job perfectly.

**A live copy protects you from a broken machine. It does not protect you from a wrong command.** For that you need the past:

| Time | |
|---|---|
| 02:00 | Full backup |
| 02:00 – 10:00 | Every change is kept in a log |
| 10:00:00 | `orders` deleted |
| Restore | The backup, plus all changes until 09:59:59, on a *separate* system |

With the backup alone, you would lose eight hours of orders. The log brings them back. This is called **point-in-time recovery**.

| Problem | Live copy | Backup and log | Comparison with another source |
|---|---|---|---|
| A server breaks | Helps, within seconds | Helps, but slowly | |
| Somebody deletes a table | Repeats the mistake | Helps | |
| An attacker has administrator rights | | Helps only if these rights cannot delete it | |
| A bug has lost 40 orders in three weeks | Has the same gap | Hard: which day was right? | Finds them, for example in the payment provider's list |

A backup job that shows "successful" proves only that a file exists. You know that it works only if you **restore it regularly**, check the data and measure the time.

## Common disaster recovery topologies and trade-offs

What waits in the second region? The more is running there, the faster you are back, and the more you pay every day:

| Model | In the second region | After a failure |
|---|---|---|
| **Backup and restore** | Only backups | Build everything, then restore. Hours |
| **Pilot light** | A copy of the data, perhaps some seconds behind. No servers | Start the servers. Often tens of minutes |
| **Warm standby** | Everything, but small | Make it bigger. Minutes |
| **Full standby** | Everything, in full size | Switch over. Minutes or less |
| **Active/active** | Everything, and it serves users now | Move the users of the lost region |

The times are only a rough idea. Measure your own.

Choose the cheapest model that meets both numbers. The ticket shop has an RPO of 10 minutes and an RTO of 60. *Backup and restore* took 80 minutes. *Pilot light* removes the 50 minutes of restoring and adds perhaps 10 for starting servers: 40 minutes, and the copy is only seconds behind. This is enough. A full standby would cost far more, and nobody asked for it.

Two prices are easy to forget. A standby with a fifth of the size must grow five times in a few minutes. And with active/active, both regions could sell seat 12, so give each seat one responsible region.

## Disaster recovery checklist

- How do we know that the old primary cannot write any more?
- How much data may we lose, and how long may we be down? Who decided this?
- Did we add up all the steps, including noticing and deciding?
- What helps if somebody deletes a table?
- When did we last restore a backup, and how long did it take?
