# Object Storage: progressive design

## When is a file saved?

Ana saves `cat.jpg`, 3 MB. The store has two parts:

- **The disks** have the bytes, under a number that nobody outside knows: `b-771`.
- **The list** says what is where: `cat.jpg` → `b-771`, 3 MB, and a checksum.

Ana had an older `cat.jpg`, and Ben is reading it at this moment. If we write the new bytes over the old ones, Ben gets half an old cat and half a new one.

So nothing is ever overwritten:

1. Write the new bytes to the disks, under a new number, `b-902`.
2. Wait until they are safe there.
3. Change **one line** in the list: `cat.jpg` → `b-902`.
4. Say "saved".

Step 3 is the moment that counts. Before it, everybody gets the old cat. After it, everybody gets the new one. If the server dies between 1 and 3, nothing has changed. There are only some bytes that nobody uses. A program cleans them up some days later.

A video of 50 GB goes up in pieces, each with its own number. The last step is again one line in the list: "this video consists of these pieces."

The list is small but important: 100 PB of 1 MB files are 100 billion lines. So it lives in a [database that is cut into many parts](../12-key-value-store/README.md), by name. It must always give the newest answer.

## Safe, without paying three times

A disk breaks. With 20,000 disks and 2 of 100 per year, that is **more than one per day**. So no file may be on one disk only.

**Three copies**, on three disks in three buildings. Two of them can break. It is simple, and good for reading. But 100 PB become 300 PB. That is a lot of money.

There is a cheaper way. Think of two numbers, 5 and 7. Save them on two disks, and save their **sum**, 12, on a third one. If the disk with the 5 breaks, you calculate it: 12 − 7 = 5. So we can lose any one of three disks, and we needed only 1.5 times the space, not twice.

Real systems do the same with more parts. This is called **erasure coding**:

| | Space for 100 PB | How many disks may break |
|---|---|---|
| Three copies | 300 PB | 2 |
| 8 parts with data + 4 calculated parts | 150 PB | 4 |

It needs half the space, and more disks may break. From the 12 parts, any 8 are enough to get the file back. If we put 4 parts into each of three buildings, one building can burn down.

What is the price?

- A read has to collect 8 parts from 8 disks. The slowest of them decides.
- To repair one lost part, 8 others must be read. With copies, it is only one.
- For a file of 1 KB, 12 tiny parts make no sense.

So use **both**: copies for small files and for files that are read all the time. And 8 + 4 for the large rest that lies there quietly.

## Disks that lie

A disk is broken: that is easy to see. It is worse when it still works, but gives back **wrong bytes**. This happens rarely. But with 100 PB, rare things happen every day.

So each part has a checksum, a kind of fingerprint. When we read a part, we calculate it again. If it does not fit, we take the other parts, calculate the right one, and write it to a new place.

But most files are never read. A backup lies there for five years. In this time, one part goes bad, and then another one. Nobody notices it, until there are only 7 good parts left, and the file is lost.

So a program reads **everything**, slowly, for example once a month, and repairs what is bad. This is the reason why a store is safe: not the many copies, but that bad ones are found and replaced *faster than new ones go bad*.

When a disk with 16 TB breaks, its parts are on thousands of other disks. So thousands of them can help at the same time, and also the new parts are written to many disks. This is much faster than filling one new disk.

### Say it in two minutes

> "The bytes and the list are separate. New bytes always go to a new place, and then one line in the list is changed. So a reader sees the old file or the new one, never a mixture.
>
> Disks break every day. Small and popular files have three copies. For the rest, I cut a file into 8 parts and calculate 4 more. Any 8 of 12 are enough. This takes half the space of three copies, and one building can be lost.
>
> A program reads all parts once a month and compares the checksums, because disks can go bad silently.
>
> The price: reading and repairing are more work, and old bytes must be cleaned up later."
