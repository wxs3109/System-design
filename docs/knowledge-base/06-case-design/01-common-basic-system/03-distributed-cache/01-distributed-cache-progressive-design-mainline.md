# Distributed Cache: progressive design

## How many machines, and who has what?

First count, for the memory and for the work:

```text
500 GB ÷ 50 GB          = 10 machines
1,000,000 ÷ 150,000     = 7 machines
```

The larger number wins: **10 machines**.

Now `product:42`. On which machine is it? The shop's servers must know this without asking. A fixed step in between helps, as in the [key-value store](../12-key-value-store/01-key-value-store-the-main-line-of-progressive-design.md#which-machine-has-the-cart): the hash of the key gives one of 16,384 **slots**, and a small table says which machine has this slot. Each server of the shop has a copy of the table.

When we add machine 11, it gets some slots from each of the others. Everything else stays.

Do we copy the data of these slots, too? For a cache, we could leave it out. The new machine starts empty and gets filled from the database. But look at the numbers: 1/11 of a million reads are 91,000 per second, and the database can do only 50,000. So yes, copy the data first, and then change the table.

**What if the memory is full?** Then something must go. Take the entries that nobody has asked for in a long time. This needs no exact order: look at five random entries, and throw out the oldest of them.

## When a machine breaks

Machine 3 breaks. Its 50 GB are gone. Nothing is really lost, because the database has everything. But at this moment, 100,000 reads per second find nothing and go to the database. It can do 50,000. So the **database** breaks, and then the whole shop.

A cache is often described as "only for speed". That is not true here. Without it, the shop does not work.

So each machine has a **copy** that takes over in a few seconds. The data goes to the copy a moment later, not at the same time. So the last few changes can be missing. For a cache, this is fine. For money, it would not be.

And between the breaking and the change to the copy? And if both are gone? So the database needs a door of its own:

- The shop's servers may send only 40,000 reads per second to it, all together. The rest gets an old answer, or "please try again".
- If 500 requests want the same missing product, only **one** goes to the database. The others wait 50 ms and find the answer in the cache.

## One product that everybody wants

A star shows `product:42` on television. 400,000 people per second want to see it. The key is on one machine, and it can do 150,000. The other nine have nothing to do.

More machines do not help, because this one key is always on one of them.

- **Keep it in the shop's servers for one second.** With 300 servers, only 300 questions per second reach the cache. This is nearly always enough. The price: a new price is visible one second later.
- How do we know which keys are hot? Each server counts its own requests for some seconds. A key that comes much more often than all others is kept.

There is also the opposite: one **very large** entry, for example a list of 20 MB. Each read needs 20 MB from the network, and all the small requests behind it wait. So cut it into pieces, and do not allow entries above 1 MB.

### Say it in two minutes

> "500 GB and a million reads per second need ten machines, and a copy of each. A hash gives the slot, and a table gives the machine. When I add a machine, only its slots move.
>
> Losing cache data is no problem in itself. The problem is the database, because it can do only 5% of the reads. So each machine has a copy, and there is a limit in front of the database. For the same missing key, only one request goes through.
>
> A very hot key stays in the shop's servers for one second.
>
> The price: the data can be a little old, and the last changes can be lost when a machine breaks."
