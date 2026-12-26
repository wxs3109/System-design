# Ranking index and the rank of one item

A charity walk gives each walker a page that shows the money raised. The site ranks the pages by amount. Three questions look alike but cost very different amounts of work:

| Question | Example |
|---|---|
| Top K | Which 10 pages raised the most? |
| Rank of one item | What position is Kim's page? |
| Neighbours | Who is just above and just below Kim? |

## Why the rank is expensive

With an ordered index on `(amount DESC, page_id)`, the top 10 is cheap: read the first 10 entries and stop.

Kim's rank is one plus the number of pages ahead of hers:

```sql
SELECT COUNT(*) + 1 FROM pages
WHERE amount > :kim_amount;   -- ties are handled below
```

The index finds where Kim's amount sits, but an ordinary ordered index does not store how many entries come before that point. The database has to read and count them. For a page in the middle of 1,000,000, that is about 500,000 entries for one number. At 200 such requests per second, it is 100 million entries per second.

Caching each rank does not help much. If one page moves from position 900 to 100, the 800 pages that it passes all move down by one.

## Store counts inside the order

Keep the pages sorted, but in groups, and store how many pages each group holds:

| Group | Count | Pages in order |
|---|---|---|
| A | 4 | Ada 900, Bo 850, Cy 800, Di 780 |
| B | 4 | Ed 700, Flo 650, Gus 640, Hal 600 |
| C | 4 | Ida 520, Jo 500, Kim 480, Lee 300 |

To find Kim's rank, first look up her amount by page ID, then find her group. Add the counts of the groups before it, and her position inside it: 4 + 4 + 3 = 11. Groups A and B were skipped without reading their pages.

With many pages there are many groups, so group the groups as well, and store a total for each larger group. With 100 entries per group, three levels hold 100 × 100 × 100 = 1,000,000 pages. A rank then reads at most 100 entries on each level: about 300 small steps instead of up to a million.

You do not have to build this yourself. Some in-memory stores have it ready-made. In Redis it is called a **sorted set**.

### Updates and neighbours

Kim receives 160 and now has 640. Remove her entry from C and insert it in B. Only two counts change: B becomes 5 and C becomes 3. So an update is cheap, too.

For the neighbours, find Kim's position and read a few entries on each side.

## Decide ties in the contract

Kim and Gus both have 640. Without a rule, their order can change between two requests. Two common rules are:

- **Different ranks.** Add a second and a third sort field: amount descending, then the time the amount was reached, then page ID. Gus reached 640 earlier, so he is 7th and Kim is 8th. Save that time together with the amount, so that a rebuild gives the same order.
- **Shared rank.** Both are 7th and Hal is 9th. The rank is one plus the number of pages with a strictly larger amount.

## The ordered view can be rebuilt

Do not make a structure in memory the only place where the amounts live. Keep each donation and each page's total in a durable database. The ranking is a [derived view](../05-source-of-truth-and-derived-view/README.md) of it, and it can be a moment late. If it is lost, fill it again from the totals.

When a donation arrives, first save it in the database. Then send the new **total** to the ranking, not the difference. If the message "Kim has 640" arrives twice, nothing bad happens. If "add 160" arrives twice, Kim has 160 too much.

## When a plain query is enough

If there are only a few thousand pages, `COUNT` reads at most a few thousand entries. If ranks may be a day old, a nightly job can sort once and save every rank. Use a ranking index when exact and fresh ranks are asked for often, over a large set.
