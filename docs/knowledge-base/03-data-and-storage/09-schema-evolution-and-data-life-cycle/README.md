# Schema evolution and data lifecycle

A food delivery service stores the delivery fee as a number of euros: `fee = 3`. Now it wants fees such as €2.50. A developer changes the column to cents and multiplies everything by 100. It takes one minute, and the test was fine.

But the service runs on 20 servers, and they get the new program one after another. For ten minutes, old and new servers work side by side. An old server reads `fee = 300` and asks a customer for 300 euros.

Remember this about every change of a table: **for a while, the old program and the new program use the same data.** Both must understand it.

## Compatibility risks

Not every change is dangerous:

| Change | What the old program does | Safe? |
|---|---|---|
| Add a field that may be empty | Ignores it | Yes |
| Add a field that must be filled | Does not fill it, and its insert fails | **No** |
| Rename or delete a field | Looks for it and fails | **No** |
| Change the meaning or the unit | Reads it wrongly, *without an error* | **No, and the worst** |

So never change the meaning of a field. Add a new one with a new name, here `fee_cents`.

## Migration stages

The way from `fee` to `fee_cents` has small steps. After each one, everything works. And until the last one, you can go back:

1. **Add** the field `fee_cents`. It is empty. Old programs do not notice.
2. **Write both.** The new program writes `fee` and `fee_cents`. It still reads `fee`.
3. **Fill in the old rows.** When *all* servers write both, a job sets `fee_cents = fee * 100` in every row where it is empty or does not match. This is called a **backfill**.
4. **Check.** Is `fee_cents` filled everywhere, and is it always 100 times `fee`?
5. **Read the new field.** Still write both. If something is wrong, go back to reading `fee`.
6. **Stop writing the old field,** and some days later delete it.

The first steps add, and only the last one removes. This is called **expand and contract**.

When may the first fee of €2.50 appear? Only after step 6. `fee` cannot hold it, so as long as anybody reads `fee`, it would be wrong.

## Protecting online updates during backfill

The job in step 3 must change 50 million rows while customers are ordering. Three rules:

- **Small pieces.** Take 1,000 rows, save them, note how far you are, wait a moment, and take the next. One giant update could block other changes for a long time. At 5,000 rows per second, 50 million take about three hours. That is fine, because nobody is waiting.
- **Safe to repeat.** If the job crashes, it starts again at the last note. Doing a piece twice must not hurt. `fee_cents = fee * 100` can run twice. `fee = fee * 100` cannot.
- **Do not overwrite newer data.** The job reads a row with `fee = 3`. Before it writes, the shop changes the fee to 4. If the job now writes 300, it is wrong. So it says: "write 300 *if the fee is still 3*".

## Retention and deletion

Data also has an end. Decide for each kind of data how long it stays:

| Data | How long | Then |
|---|---|---|
| Position of the courier | 30 days | Delete |
| Order | 1 year for the app, 10 years for the tax office | Move to cheap storage, then delete |
| Shopping cart | 7 days without a change | Delete automatically |

Many databases can delete automatically after a time. This is called **TTL**, time to live. It is often a little late. So if a code is valid for ten minutes, also check the time when you read it.

### Soft deletion, hard deletion and tombstones

A restaurant deletes a dish. There are two ways:

- **Soft:** set `deleted_at = now`. The row stays, and every query must leave it out. You can undo it, and old orders can still show the name of the dish.
- **Hard:** remove the row. It is gone, and it saves space.

If a customer demands by law that their data be deleted, soft is not enough. And the copies count, too: the search index, the report store, the files.

There is one more trap. The dish is deleted, and then a late message arrives: "new price for this dish". A program that knows nothing of the deletion creates the dish again. So keep a small note, "dish 88 was deleted in version 5", for as long as old messages can still arrive. This note is a **tombstone**. You know it from [replication](../../02-core-concepts/03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#read-repair-anti-entropy-and-tombstones).

## Replicas, backups, derived data and archives

On Tuesday at 15:00, somebody deletes the table of restaurants by mistake. You have four other copies. Which one helps?

| Copy | Does it help? |
|---|---|
| **Replica** | No. It follows every change, so the table is gone there one second later |
| **Search index** | Hardly. It has the names, but not the bank accounts |
| **Archive** of old orders | No. It has other data |
| **Backup** from last night | **Yes.** It shows an earlier moment |

A backup from last night knows nothing of Tuesday's changes. For these, you need the log of changes since then, too.

One more thing is easy to forget. After the restore, customers who were deleted this morning are back. So delete them again before you open the system.
