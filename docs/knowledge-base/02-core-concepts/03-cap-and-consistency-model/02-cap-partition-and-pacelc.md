# CAP, Network Partitions and PACELC

## What CAP guarantees mean

A bank keeps card data in two regions, East and West. Each region has a copy and serves its own shops. Then the connection between them breaks. This is called a **network partition**: both sides run, but they cannot exchange messages.

| Time | East | West |
|---|---|---|
| 10:00:00 | Cannot reach West | Cannot reach East |
| 10:00:01 | A customer blocks a stolen card. East saves it and says "blocked" | Knows nothing about it |
| 10:00:05 | | A shop asks: is this card active? |

West's copy says "active". It has two choices:

- **Answer "active".** The shop gets an answer, but an old one. The thief can pay.
- **Refuse, or wait.** Nobody gets a wrong answer, but the shop gets none. The connection may never return, so waiting may never end.

West cannot find out which case it is in. "The card was blocked" and "nothing happened" look the same from its side. That is **CAP**: during a partition, a replicated service cannot guarantee both of these for every request:

- **Consistency (C):** the copies behave like a single one. If a write has finished before a read starts, the read returns that write or a newer one. The exact name is *linearizability*. It is not the C in ACID.
- **Availability (A):** every request to a working node gets a real answer in the end. An error or a refusal does not count. CAP sets no time limit, so this is not the availability of an SLO.

**Partition tolerance (P)** says that messages between nodes may be lost, and that the design has to cope with it.

## When CAP matters

CAP answers one question: what do copies do when they cannot reach each other? Many other problems look similar:

| Problem | Is it CAP? |
|---|---|
| Two regions cannot communicate, and both receive writes | Yes |
| The regions can communicate, but each write takes 100 ms | No. It is about latency (see [PACELC](#pacelc-and-normal-operation-latency)) |
| Two threads change the same counter in one process | No. It is a race |
| A server loses data when its disk fails | No. It is about durability |
| A transaction reads another one's unfinished change | No. It is about isolation |

In practice a node sees only a timeout. It cannot know whether the other side has crashed, is slow or is cut off. It must decide anyway.

## Choose per operation, not per product

"Our shop is AP" says very little. One shop makes different choices during the same partition:

| Operation | A wrong answer costs | Choice |
|---|---|---|
| Show a product description | Almost nothing | Answer from the local copy |
| Add an item to the cart | A cart that must be merged later | Accept now, merge later |
| Sell the last item | One item sold twice | Refuse unless the authority confirms |

### Prefer consistency during a partition (CP)

A replica that cannot be sure waits or refuses. This protects seats, money, unique names and sensitive permissions.

It does not have to stop everything. Take five replicas, three in East and two in West, and a rule that a majority must agree. During the partition East still has three of five and continues. West has two, so it refuses. Because two majorities always share a member, the sides can never both decide.

Tell the user what you know: "We cannot confirm right now" or "Your order is still pending". Pending is not a success.

### Prefer availability during a partition (AP)

Each side accepts requests, and the copies are merged after the connection returns. This suits drafts, carts, settings and measurements.

The price is a merge rule. Decide it before the partition. "The newest wins" can throw away an edit, and "keep everything" can bring back an item that the customer removed.

### Mix guarantees within a checkout

During the partition a customer reads an old description, adds a lamp to the cart and pays. The first two steps work. At the last step the shop checks the price and the stock with the authority. If it cannot reach the authority, it does not sell, whatever the cached stock number says.

## Why network partitions cannot be ignored

"We choose CA" is not a third option. If a service stops during a partition, it has given up availability. The partition happened all the same.

A single database avoids the problem of disagreeing copies, and it is often the right start. But the application can still lose the connection to it. Say which connections may fail and what each side can safely do.

## PACELC and normal-operation latency

Partitions are rare. The bigger cost of consistency is paid every day, when the network works. **PACELC** adds that half: during a **P**artition, choose between **A**vailability and **C**onsistency; **E**lse, choose between **L**atency and **C**onsistency.

A service in the US keeps a second copy in Europe. Saving takes 5 ms in each region, and a message there and back takes 90 ms. The US saves its own copy and sends the write to Europe at the same time, so the answer from Europe arrives after 90 + 5 = 95 ms. The service handles 300 writes/s:

| Design | A write takes | Europe is unreachable | The US region is lost |
|---|---:|---|---|
| Reply after both have saved | about 95 ms | Writes stop | No confirmed write is lost |
| Reply after the US has saved, copy later | 5 ms | Writes continue | Writes that were not copied are lost |

How many are lost in the second design? If Europe lacks the last two seconds when the US region fails, about $300\times2=600$ confirmed writes. Whether that is acceptable depends on the data: 600 page views, probably; 600 payments, no.

A third design gives each user a **home region**. Ana lives in Berlin, so her writes and her own reads go to Europe and are fast. When she travels to New York, they cross the ocean.

Reads face the same choice. Right after a write in the second design, a reader in Europe can get the old value from the local copy in 5 ms, or ask the US for the latest one and wait about 95 ms. That is latency against consistency, on a day when nothing is broken.

## Worked partition decisions

### Ticket booking

At most one order may own a seat. One shard is the authority for this seat. It changes the seat from `AVAILABLE` to `HELD` in one step, and later confirms only the order that has this hold, if the hold has not expired.

During a partition, a region that cannot reach this shard still shows the seat map, with the time of its last update. It does not confirm anything. Afterwards it looks up what the shard has decided about open requests.

### Shopping cart

The cart contains milk. Ana's tablet is offline. On her phone she removes the milk. On the tablet she adds milk once more. What should the cart contain when both are connected again?

Give each *addition* its own number:

| Step | Phone | Tablet |
|---|---|---|
| Start | milk #1 | milk #1 |
| Changes while disconnected | removes #1 | adds milk #2 |
| After merging | milk #2 | milk #2 |

The removal applies to #1 only, because that is what the phone saw. So the old copy of #1 on the tablet does not bring it back, and the new #2 is not lost. Joining the two lists without numbers would bring back everything that the phone removed. At checkout, the shop checks prices and stock with the authority as usual.

## Interview test

Name the operation, who decides, what each side does, what the user sees and how it recovers:

> Only the seat's shard can confirm it. During a partition, the cut-off region shows the seat map with its age, because a wrong click costs little. It refuses to confirm, because two owners cost a lot. The user sees "not confirmed yet". After the connection returns, we look up the request by its key before trying again.
