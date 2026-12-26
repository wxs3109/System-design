# Pastebin

Mia has a long error message from a program. She puts the text into a website and gets a short link, `paste.example/x7Kp2`. She sends the link to Ben. This is one page about the difference to the [URL shortener](../01-url-shortener/README.md). You do not need to practice this case.

**The task:** 1 million new texts per day, 10 times as many reads. A text has 10 KB on average and at most 10 MB. Mia can choose that it is gone after a day.

## What is the same

The short key. Everything about it is in the [URL shortener](../01-url-shortener/01-url-shortener-the-main-line-of-progressive-design.md).

## What is different: the text is large

A long web address has 100 bytes, and a text has 10 KB. In a year, these are 3.6 TB. A database can do this, but it is expensive, and each backup gets slow.

So divide it:

| In the database | In the [object storage](../../01-common-basic-system/05-object-storage/README.md) |
|---|---|
| key, owner, end time, where the text is | the text itself |

Saving goes in this order: **first the text, then the row**. If the program breaks in between, there is a text that nobody knows. A cleaning program removes it later. The other way round, there would be a link to a text that does not exist.

Reading: look for the row, check the end time, and load the text. A text never changes, so a cache or CDN can keep it.

## Gone after a day

At the end time, nobody goes through the table and deletes. It is enough that each **read** checks: `now < end time`? If not, the answer is "not found". The row and the text are deleted some time later, at night.

But careful with the CDN. It does not ask our database. So it may keep a text only until its end time, and not longer.

**What to remember:** large things go into the object storage, and the database has only the small row that says where they are.
