# Sources of truth and derived views

A shop site has a page "Best-selling books this week". To show it, the database reads the week's 2 million order lines, counts them per book, and sorts. That takes six seconds, and 500 people per second open the page.

The answer is nearly the same for all of them. So calculate it once, and keep the result: a small table with 100 books. Now each visitor reads 100 rows.

This table is a **derived view**: data that is calculated from other data so that a question is quick to answer. The order lines are the **source of truth**.

The view is right only for a moment. A new order comes in, and the table is already a little old. This is the deal that you make with every derived view: **reads get faster, and in return you have a second copy that can be late or wrong.**

One test tells you which is which. Delete the table of best sellers: you can calculate it again. Delete the order lines: nobody can bring them back.

## When to build a derived view

Not for every slow question. Try the cheap things first:

1. **An index.** "The last 20 orders of Mia" needs only an [index](../04-index-and-query-path/README.md). No copy, no delay.
2. **A short-lived cache.** If it is enough to keep the result for a minute, a [cache](../../04-Infrastructure-Components/04-distributed-cache/README.md) can do that.
3. **A derived view,** if the calculation is too heavy for both, or if the question needs another kind of store, such as a search engine.

The best sellers need the third. No index makes two million rows small. And with a cache, somebody would still wait six seconds each time it runs out.

## Derived view contract

Before you build it, answer four questions. Here for the best sellers:

| Question | Answer |
|---|---|
| **From what is it calculated?** | The paid order lines of the last seven days |
| **How late may it be?** | Ten minutes |
| **What must never be late?** | A book that was taken off sale must not be shown. So the page checks this for its 100 books each time |
| **How do we build it again?** | Read the order lines of seven days. Takes six seconds |

The third question is the one that people forget. Late *numbers* are harmless. A late *ban* is not. So the page does not trust the view for it. It asks the source.

## Case: News Feed

The home page of a [news feed](../../06-case-design/02-specific-application-system/03-news-feed/README.md) shows the newest posts of all the people whom you follow. If Ben follows 300 people, the page needs the newest posts of 300 authors, merged by time. That is a lot of work for one click.

So each reader gets a prepared list:

```text
FeedItem(reader_id, created_at, post_id)
```

When Ana posts something, her post's ID is added to the lists of her followers. Ben's page now reads one list.

Notice what is *not* in the list: the text. The page takes 20 IDs from the list and reads the 20 posts from the source. This has two advantages. If Ana corrects a typing error, no list must change. And if she deletes the post, it is gone from every page at once, although its ID is still in 5,000 lists. The left-over IDs can be cleaned up later.

## Derived-view monitoring

The program that fills the lists has a mistake: it skips posts without text, which have only a photo. It reports no error, and its queue is empty. Everything looks healthy. But some posts never appear.

So do not ask only "is the program running?" Compare the *result* with the source:

- **Is something missing?** Every hour, take 1,000 posts that are at least ten minutes old, and one follower of each. Are they in the lists? If 30 are not, 3% are missing.
- **How late is it?** Measure from the moment of the post until it can be read in a list. An empty queue does not tell you this.

If the lists are wrong, repair the program and then build them again from the posts and the followers. That is the good thing about derived data: a mistake in it is never final.
