# Data design process

A city has 2,000 parcel lockers with 50 boxes each. A courier reserves a free box in the app and puts the parcel in. The customer gets a code and opens the box with it. Which database would you use?

Nobody can answer that yet. "We use MongoDB" is not a design, because you cannot say what the database must be good at. So do not start with a product. Start with something that a user *does*, and ask five questions:

| Question | The courier reserves a box |
|---|---|
| **What changes?** | Box 7 is taken, and there is a new parcel record |
| **What must never go wrong?** | One box never gets two parcels |
| **Who looks for it later, and how?** | The customer, by parcel number |
| **How much is it?** | 60,000 parcels a day, kept for one year |
| **What is only a copy?** | "12 boxes free" on the map |

The product comes last. This lesson goes through the questions once with the lockers. The next topics take them one by one.

## From user action to atomic commit

Write down what happens when the courier taps "Reserve":

1. Find a free box: number 7.
2. Mark box 7 as taken.
3. Save the parcel with its box, its code and the time.
4. Send the code to the customer.

Now ask after each step: **what is left if the program stops here?** After step 2, box 7 is taken for ever, but there is no parcel in it. So steps 2 and 3 belong in *one* [transaction](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/README.md): both happen, or neither.

What if two couriers see box 7 at the same moment? Then step 2 must say "take box 7 *if it is still free*". Only one of them gets it. The other one gets another box.

Step 4 may be a few seconds late, but it must not be forgotten. So the same transaction also saves a note "send this code". A small program sends it later. You know this note as the [outbox](../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md).

One action has now told you which records exist, and which of them change together.

## Write down how the data is read

A record that you cannot find quickly is useless. So list who asks for what:

| Who | Question | Find by | How many rows |
|---|---|---|---|
| Customer | Where is my parcel? | Parcel number | 1 |
| Courier | Which boxes are free here? | Locker | At most 50 |
| Support | Which parcels have been waiting longest? | State, oldest first | One page of 50 |

Each row of this list becomes a key or an index:

```text
Box(locker_id, box_no, size, parcel_id)          key: (locker_id, box_no)
Parcel(parcel_id, locker_id, box_no, state,      key: parcel_id
       code, stored_at)                          index: (state, stored_at)
```

The last question shows why the list matters. A year has 60,000 × 365 = 21.9 million parcels. Without the index, the database reads all of them to find the 50 oldest that are still waiting. With it, it reads 50.

## Choose the store last

Now the numbers can decide. 60,000 parcels a day are less than one per second. Even ten times as many at the busiest hour is only 7 per second. At 500 bytes each, a year of parcels takes about 11 GB.

That fits easily into one ordinary relational database, and it has the transaction that the boxes need. "We use PostgreSQL" is now an answer with a reason.

The same action can still need a second store. The courier also takes a photo of each parcel, 2 MB in size. That is 60,000 × 2 MB = 120 GB *per day*, ten times more than all parcel records of a year. So the photos go to [object storage](../06-large-object-and-object-storage/README.md), and the parcel record keeps only their address.

And the "12 boxes free" on the map? It is a copy, and it may be half a minute old. The reservation never trusts it. It looks at the box itself.
