# Key-Value Store: progressive design

We follow one key: `cart:mia`.

## One machine first

Mia puts socks into her cart. The simplest store is one machine that does three things:

1. Write the change at the end of a file, the **log**. If the machine restarts, it reads the log and knows everything again.
2. Put the value into a table in memory.
3. Answer "saved".

When the table in memory is full, it goes to disk as a sorted file. ([How this works in detail](optional/optional-lsm-storage-engine.md) is optional.)

This is fast, because writing at the end of a file is the easiest work for a disk. And reading `cart:mia` needs one look into memory, or very few into files.

How much can one machine do? Let us say 50,000 small operations per second, and 4 TB of data. Its disk has 6 TB, but a third should stay free. We have 100 TB and 1,000,000 requests per second. And if the machine breaks, all carts are gone. So we need **many machines** and **several copies**.

First the count. With three copies of everything, 100 TB become 300 TB. At 4 TB for each machine, that makes **75 machines**.

Is that enough for the work, too? Each write goes to three machines, and each read asks all three:

```text
500,000 × 3  +  500,000 × 3  =  3,000,000 operations per second
3,000,000 ÷ 75               =  40,000 for each machine
```

40,000 is less than 50,000, so 75 machines can do it. There is not much room, so in reality we would take some more.

## Which machine has the cart?

The obvious idea: calculate a number from the key, and take the remainder. `hash("cart:mia") % 75` gives the machine. It works until we buy machine 76. With `% 76`, almost every key gets another machine, and nearly 100 TB must move.

So put one step in between. Cut the data into **4,096 partitions**. This number never changes. Then a small table says where each partition is:

```mermaid
flowchart LR
    K["cart:mia"] -->|"hash % 4,096"| P["Partition 1,300"]
    P -->|"table"| M["Machines 7, 31 and 60<br/>one in each zone"]
```

Each partition has about 24 GB. Machine 76 takes some partitions from each of the others in its zone, together about 4 TB. **Only what it really needs is moved.**

While a partition moves, the old machine still answers. The new one copies the data and gets all new writes, too. When it has everything, we change the table.

Who keeps the table? It is small, but everybody must agree on it. So it lives in a [small store that always has one answer](../../../04-Infrastructure-Components/09-service-discovery-configuration-and-coordination/README.md), and each machine has a copy. If your copy is old, you ask the wrong machine. It says: "Not mine any more. Get the new table."

Another way without a table is [consistent hashing](../../../02-core-concepts/08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md#consistent-hashing-with-virtual-nodes). It has the same goal: a new machine moves only its own part.

## Three copies, but how many must answer?

Machines 7, 31 and 60 have Mia's cart, each in another zone. She adds a hat. Any of our machines can take her request. It sends the hat to all three. When does it say "saved"?

- **Wait for all three.** If one of them is down, Mia cannot save anything. Bad.
- **Wait for one.** Very fast. But if this one breaks before the others have written it, the hat is lost.
- **Wait for two.** One may be down, and there are still two copies. We take this.

For reading, it also asks all three and waits for the first two answers. This fits together:

```text
write:  7 ✓  31 ✓  60 (missed it)
read:            31 ✓  60 ✓          → 31 has the hat
```

Two of three were written, and two of three are read. So at least one machine is in both groups, and it has the hat. This is the rule `R + W > N`: here 2 + 2 > 3. The newer version wins, and the reader gets the hat.

It also helps the speed. The slowest of the three does not matter, because we wait only for two.

A team can choose other numbers:

| Wait for | Good for | Price |
|---|---|---|
| Write 2, read 2 | carts, sessions | always waits for two |
| Write 2, read 1 | settings: read often, a little old is fine | may read an old value |

### When two are not there

Zone C is cut off from the others, and a request arrives there. In zone C is only machine 60. The normal rule says: error. But for a cart, we wanted no error page.

So for the carts we allow **stand-ins**. Machine 61, also in zone C, takes the hat for the others and writes a note: "This belongs to machine 7." Now two machines have it, and we can say "saved".

The price: during this time, somebody in zone A reads the cart *without* the hat. A team that cannot accept this turns the stand-ins off, and then gets an error in such moments.

## Two carts for one person

The zones are still cut off. Mia's cart is `shoes`. Her phone talks to zone A and adds a **hat**. Her laptop talks to zone C and adds **socks**. Both hear "saved". Then the connection comes back, and there are two carts:

```text
A:  shoes, hat
C:  shoes, socks
```

Which one is right?

**The newest one wins.** Compare the times and keep the later one. This is simple. But if the socks were later, the hat is gone, although we said "saved". And the clocks of two machines are never quite the same. For a login session or a setting, this is fine. The newest one is what we want there.

**Keep both and let the shop decide.** The store must notice that nobody saw the other change. For this, each value carries counters: how many changes did each machine make?

| Cart | Counters |
|---|---|
| shoes | A:1 |
| shoes, hat | A:2 |
| shoes, socks | A:1, C:1 |

Compare the last two. The first one has more from A, the second one has more from C. So **none of them contains the other**. A `GET` that finds both returns both. The shop puts them together: `shoes, hat, socks`. This is saved through machine A. Take the higher number of each counter, and A adds one for itself: `A:3, C:1`. That is higher than both, so the two old ones can go.

The price is work for the shop: it must know how to put two carts together. So let each team choose: "newest wins" for simple values, "keep both" if no change may be lost. More about it is in the [optional page](optional/optional-versioning-and-conflict-resolution.md).

### Deleting is also a change

Mia empties her cart, and machine 60 is down at this moment. If machines 7 and 31 simply forget the key, then 60 comes back later with the old cart. It looks as if the others missed something, and the cart is copied back to them.

So do not forget. Write a **mark**: "deleted, version 5". This mark wins against the old cart. After ten days it can go, if all three copies were compared in this time.

## When a machine is gone

Each machine says to some others every second: "I am here." When machine 60 is silent for some seconds, the others stop waiting for it. But they do not start to move its 4 TB. Most machines come back after a few minutes.

| How long | What happens |
|---|---|
| **Minutes** (a restart) | The others keep the missed writes as notes. When 60 is back, it gets them |
| **Hours**, or notes got lost | Compare the copies and repair the differences |
| **For ever** (the machine is broken) | A person or a program decides: 60 is out. Its partitions get new homes |

**Comparing without sending everything.** One partition has 24 GB. Do not send it. Cut it into 1,000 pieces and calculate one number for each piece. The two machines compare only these numbers. If piece 417 is different, they look into piece 417. A program does this all the time in the background. And when a `GET` sees that one of the answers is old, it repairs this key at once.

**A new home.** The 4 TB of machine 60 are not on *one* other machine. The other copies are spread over many machines. So about 50 machines each send 80 GB, to many others. At 50 MB per second for each of them, it takes **less than half an hour**. From one machine to one other machine, it would take almost a day. A second broken machine in this time would be dangerous, so it is good to be fast.

## One key that everybody wants, and the whole picture

The key `settings:homepage` is read by every visitor: 100,000 times per second. It has three machines, like every other key, and each can do 50,000. The other 72 machines do not help.

- **Remember it for one second** in the shop's servers. With 200 servers, there are 200 questions per second, not 100,000. This helps in almost all cases.
- If a key is *written* that often, this does not help. Then the team has to cut it into several keys, for example `counter:1` up to `counter:20`.

What do we watch? The time of the slowest 1% of requests, for each machine. How full the disks are: at 70%, we add machines. And how many differences the comparing program finds.

### Say it in two minutes

> "The store has GET, PUT and DELETE for 100 TB. With three copies and 4 TB for each machine, that is about 75 machines.
>
> A hash gives the partition, and a small table gives its three machines, one in each zone. The number of partitions never changes, so a new machine moves only its own part.
>
> A write goes to all three, and we wait for two. A read also waits for two, so it sees the last saved write. If a zone is cut off, stand-ins take the writes. Then two versions are possible. For simple values the newest wins. For carts we keep both, and the shop puts them together.
>
> Short outages are repaired with notes, longer ones by comparing. A broken machine is rebuilt from many others in under half an hour.
>
> The price: a cart can be a little old when the network is broken. If I needed 'sell the last ticket only once', I would take a database with one leader."
