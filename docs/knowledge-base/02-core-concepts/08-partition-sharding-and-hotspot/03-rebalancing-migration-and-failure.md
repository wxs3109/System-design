# Rebalancing Shards and Recovering Interrupted Migrations

## Why a snapshot alone loses writes

Partition 417 moves from machine 9 to machine 12, while users keep writing. The obvious way is to copy it and then switch:

| Time | What happens |
|---|---|
| 10:00 | The copy starts. It contains everything until 10:00 |
| 10:05 | Ana changes her address. Machine 9 saves it and confirms |
| 10:20 | The copy is ready on machine 12. All requests now go there |
| 10:21 | Ana sees her *old* address |

Everything that was written between 10:00 and 10:20 is missing. "Write to both during the copy" sounds like a solution, but then two machines accept writes. One write can fail on one side, or two writes can arrive in a different order, and the two copies differ without any error.

## Online migration protocol

It works with one writer and a log. Machine 9 numbers every change:

1. **Copy.** Take a snapshot, and note the last change in it: number 5,000. Users continue to write to machine 9.
2. **Catch up.** Machine 12 loads the snapshot and then applies changes 5,001, 5,002 and so on. After a while it is only a few changes behind.
3. **Compare.** Take both at the same number, for example 80,000. Do they have the same number of rows, the same checksums?
4. **Stop the writes on machine 9.** This is the only pause, usually short. The last change is number 80,350.
5. **Finish.** Machine 12 applies everything up to 80,350.
6. **Switch.** The table gets version 58: "417 is on machine 12". Only now does machine 12 accept writes. Machine 9 answers late requests with "not here, version 58".
7. **Clean up later.** Keep the old copy for some days, but only for reading.

The order of 4, 5 and 6 is the heart of it. **At no moment do two machines accept writes.**

Why not simply switch back if something goes wrong on the next day? Because machine 9 has none of the new writes. The way back is a second move, with the same steps in the other direction.

## Correctness during migration

Two details are often forgotten:

- **Deletions are changes, too.** If the log contains only new and changed rows, a photo that was deleted at 10:05 is back at 10:20.
- **The same change may arrive twice,** because the copying was interrupted. Applying change 5,017 a second time must not change anything.

## Recovering an interrupted migration

The program that controls the move can crash at any step. So it saves after each step where it is, and continues from there.

If a machine fails, ask who owns the writes. Before the switch it is machine 9, and after it machine 12. Use a replica of *that* machine. And make sure that machine 9 has [really stopped writing](../07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md#fencing-the-old-primary) before you switch.

## Rebalancing Strategy

Which partition should move? Look at two machines with 64 partitions and 1 TB each:

| | Requests/s | CPU |
|---|---:|---:|
| Machine 3 | 24,000 | 85% |
| Machine 7 | 5,000 | 20% |

Both hold the same amount of data, but one does five times the work. So balance the *load*, not only the size. Moving two or three busy partitions from 3 to 7 helps more than moving twenty quiet ones.

Do not react to every small difference. If a program moves partitions as soon as the load differs by 5%, they travel back and forth all day, and the copying itself becomes the load. Use a clear limit, a waiting time between moves, and a switch to turn the program off.

## Verify migration is complete

Before you delete the old copy, check: is every change up to number 80,350 in the new one? Do some real queries give the same answer at the same change number? Are the errors and the slowest 1% as before? Does anybody still ask machine 9?

For a complete example, see [News Feed: Online Migration and Consistency Verification](../../06-case-design/02-specific-application-system/03-news-feed/07-sharding-extension-news-feed/04-online-migration-and-consistency-verification.md).
