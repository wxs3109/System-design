# When Is Sharding Needed?

## Which constraint justifies sharding?

**Sharding** means that one machine no longer holds all the data. Users 1 to 1,000,000 are here, the next million are there. It is a big step, and it is hard to undo. So begin with the question: which limit of *one* machine do we really hit?

Take a social network. Its database holds 2 TB. At peak, there are 60,000 reads/s and 3,000 writes/s. In a load test, one machine handled 15,000 reads/s and 8,000 writes/s within the promised time.

Reads are four times too many. But that is no reason to shard: every copy can answer reads, so a cache or some read replicas are enough. Writes are the interesting number, because **every copy must do every write**. More copies do not help with writes at all. And 3,000 is well below 8,000.

Two years later, the picture has changed:

| Limit of one machine | Now needed | Hit? |
|---|---|---|
| 8,000 writes/s | 20,000 writes/s | **Yes** |
| 16 TB of disk, of which 12 are safe to use | 12 TB | **Almost** |
| Restore in 4 hours or less | 12 TB at 200 MB/s: almost 17 hours | **Yes** |

Now there are three good reasons. With eight shards, each one takes about 2,500 writes/s, holds 1.5 TB and is restored in about two hours.

There are two more reasons that have nothing to do with size. The law may require that the data of European users stays in Europe. Or a failure must not hit all customers at the same time.

"Perhaps we will grow" is not on the list. The costs of sharding start on the first day.

## Alternatives before sharding

| Problem | Try first |
|---|---|
| Too many reads | Index, cache, read replicas |
| Writes are slow | Shorter transactions, fewer indexes, several rows in one write. Move extra work to a queue |
| The disk is full | Move photos to object storage, and old data to an archive |
| One customer disturbs the others | A limit per customer |
| Everything at once | A larger machine. Boring, and often enough for years |

One problem stays even with a hundred shards: a **hot key**. If a famous person has one row that everybody updates, this row lies on *one* shard, and that shard is as fast as a single machine. See [Hotspots](04-hotspot-and-cross-shard-operation.md).

## Define the sharding boundary first

Two rows on the same shard can change in one local transaction. Two rows on different shards cannot. So first ask: **what must change together?** Keep that on one shard.

A ticket shop divides by show, not by customer. Then two customers who want seat 12 reach the same shard, and one transaction decides. The price: a very popular show is a hot spot.

## Separate logical partitions from physical shards

The simplest rule is `hash(user_id) % 16` for 16 machines. It works until you buy the 17th machine. `% 17` gives most users a different number, and about 94% of all data must move.

So put a step in between. Divide the data into many small **partitions** whose number never changes, and keep a table that says where each one lives:

```mermaid
flowchart LR
  n0["user_id"] -->|"hash % 1,024"| n1["Partition 417"] -->|"look up in the table"| n2["Machine 9"]
```

With 1,024 partitions on 16 machines, each one has 64. The 17th machine takes over about 60 of them, a few from each of the others. That is 6% of the data instead of 94%. No user changes the partition. Only some partitions change the machine.

Somebody has to keep this table, and every client must notice when it changes. The [next lesson](02-shard-key-and-routing-strategy.md#routing-versions) and the [lesson about moving](03-rebalancing-migration-and-failure.md) deal with that.

## Cells as failure domains

You can divide more than the database. A **cell** is a complete small system: servers, queue, cache and database for, say, 50 customers. With 20 cells, a failure or a bad release in one cell hits 50 customers and not all 1,000.

This works only if the cells really share nothing important. If all 20 use the same login service, they all fail together with it.
