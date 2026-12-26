# Evolution and Data Migration

A parcel company has 300 million parcels in an old database and wants to move them to a new one.

**First ask: can we just stop?** Switch everything off, copy, compare, and start with the new database. If all of this takes 40 minutes and the company may stop for an hour at night, do exactly this. It is by far the simplest and safest way.

Here, the copy takes 14 hours. The company cannot stop for so long. So the data must move while people work with it.

## Copying history without losing live changes

1. Start to keep a **list of all changes** in the old database. Say we are at change 5,000.
2. **Copy** all 300 million parcels, piece by piece. This takes 14 hours.
3. **Apply** all changes since 5,000 to the new database.
4. Go on applying. From now on, the new database is only seconds behind.

**Why does the list come first?** During the 14 hours, people change thousands of parcels. A parcel that is copied in the first hour and delivered in the third would be wrong in the new database. The list knows about it.

After each piece, note how far you are. If the copy stops after 9 hours, it goes on from there.

**Why not let the program write into both databases?** It looks simpler. But one of the two writes can fail, and then the databases differ, and nobody knows which one is right. It is better if one writes and the other follows.

### The deleted parcel that comes back

The list gets very long in 14 hours. So many teams apply the changes already during the copy. Then this can happen:

| Time | What happens |
|---|---|
| 10:00 | The copy program reads parcel 77 from the old database. This is version 7 |
| 10:01 | A customer has parcel 77 deleted. This is version 8. The list deletes it in the new database, too |
| 10:02 | The copy program writes parcel 77, version 7, into the new database |

The parcel is back, although the customer wanted it deleted. So the new database keeps a small note: "77 is deleted, version 8". And it takes a parcel only if its version is **higher** than the one it knows. Version 7 is refused.

## Verifying data and behavior before cutover

Both databases have 300 million parcels. So is everything right? No. If one parcel is missing and another is there twice, the number is the same.

Compare in three ways:

- **Piece by piece.** Cut the data into pieces of 100,000 parcels and calculate a checksum for each piece on both sides. If two are different, look into this piece.
- **By meaning.** Is the sum of all open fees the same, for each country?
- **With real questions.** Send 1% of the real reads to the new database as well. The customer still gets the *old* answer, but you write down each difference. This is called a **shadow read**.

After one day, the shadow reads show 40 differences in 3 million. 38 of them are parcels that were changed a second earlier, so the new database was just behind. But in 2 of them, the delivery time is wrong by one hour. The new program reads the time zone in another way. No checksum could show this, because the *data* was the same.

Do not go on until you can explain every kind of difference.

## Transferring write authority and rolling back

Do not switch the whole company at once. Begin with one small country, for example Malta:

1. The old database stops accepting changes for Malta. This lasts a few seconds.
2. Wait until Malta's last change has arrived in the new database. Compare Malta once more.
3. From now on, Malta writes into the new database. The old one goes on refusing.
4. Watch it for a week. Then take the next country.

At any moment, only **one** database may write for Malta. That is the most important rule of the whole move.

### The way back

After three days, the new database is much too slow for Malta. "Then let us switch back!" But the old database knows nothing about these three days. All new parcels would be gone.

So prepare the way back **before** you switch. From the moment of the switch, the changes flow in the other direction, from the new database to the old one. Then going back is the same small procedure: stop writing in the new one, wait until Malta's last change has arrived in the old one, and switch.

This works only as long as the old database can store everything that the new one has. So wait with new features, such as a new kind of parcel, until you are sure that you will not go back.

And delete the old database only when the last country has moved, all comparisons are clean, and some weeks have passed.
