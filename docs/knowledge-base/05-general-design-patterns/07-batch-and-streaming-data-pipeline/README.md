# Batch and Streaming Data Pipelines

A power company has a million smart meters. Every 15 minutes, each one sends how much power was used since the last time. That is about 1,100 values per second, or 96 million per day.

From these values, the company makes two things: a **bill** at the end of each month, and a **page** where people can see how much power they are using today.

## How fresh must the result be?

There are three ways to work through such data:

| | Batch | Small batches | Stream |
|---|---|---|---|
| How it works | Every night, take all values of the day | Every 5 minutes, take the new values | Take each value when it arrives |
| The result is behind by | Up to a day | Some minutes | Seconds |
| After a mistake | Run the night again | Run the last 5 minutes again | Bring back its saved state, then read on from there |
| What you run | A job for an hour | A job every few minutes | A program that is always on |

**Take the slowest one that is still fresh enough.** It is the simplest.

- The bill comes once a month, so a nightly batch is enough.
- For the page, it is fine if a value shows up 5 minutes after it arrives, so take small batches.
- Later, the company buys meters that send an alarm at once when they get too hot. People should be warned within 10 seconds. *This* needs a stream.

"Then let us use the stream for everything" sounds modern. But a stream holds half-finished sums in its memory, must save them all the time, and is harder to repair. For a bill, it brings nothing.

## Publishing a complete result

The nightly job adds up 96 million values and writes one line for each of the million customers. After 600,000 lines, it crashes.

If the job writes into the table that the customers see, 600,000 people now have the new sum, and the rest have the old one. Nobody can see which is which.

So write beside it, and switch at the end:

1. Write everything into a **new table**, for example `usage_2026_03_14_try_2`.
2. **Check** it. Are there a million customers? Is the sum similar to yesterday's?
3. **Switch.** The name "current" now points to `try_2`.

The switch is one small change. Before it, everybody sees the old day. After it, everybody sees the new one. If the job crashes, or the check fails, nothing has happened yet. Throw the table away and start again.

### Where do the small batches go on?

The job for the page runs every 5 minutes. It has added the values up to number 6,000 and notes: "done up to 6,000". This note is called a **checkpoint**. Again, it can stop in the middle:

| Order | It stops in between | Result |
|---|---|---|
| First the note, then the sums | The values are never added | Too low |
| First the sums, then the note | After the restart, the same values are added again | Too high |
| Both in **one transaction** | Both are there, or neither | Right |

What if the sums and the note are in two different databases? Then save the sums first, but in a way that can be repeated. "Add 3 kWh to Ana's day" is bad, because the second time, it adds 3 again. "Ana, 10:00 to 10:15: 3 kWh" is good. If you write it twice, it is still 3.

## Event time, late data and revisions

A meter in a cellar often has no signal. It measures a value at 23:50 on Monday, but the value arrives on Tuesday at 02:00. To which day does it belong?

To Monday. What counts is when it was **measured**, not when it arrived. The first is called **event time**.

But a job that adds up Monday at 00:05 does not know this value yet. How long should it wait? Look at the data. At this company, it looks like this:

| After | Values that have arrived |
|---|---:|
| 5 minutes | 98% |
| 3 hours | 99.9% |
| 3 days | Nearly all |

There is no right number for everything. It depends on the result:

| Result | How long to wait |
|---|---|
| The page | Not at all. Show what you have, and correct it when more arrives |
| The sum of the day | Until 03:00 |
| The bill | Until the 4th of the next month. What comes even later goes on the next bill as a correction |

So **say beforehand what happens to late values**. Correcting is fine. Dropping them without telling anybody is not.

(A stream has the same question. It uses a **watermark**. This is its guess: "I have probably seen everything up to 23:50." It is a guess, not a proof.)

### Calculate a month again

In April, somebody finds a mistake: in March, the night price was wrong. All of March must be calculated again.

This works like the nightly job. Take the saved values of March, write into a new table, compare it with the old one, and switch. Let it run slowly, so that the daily jobs do not suffer.

It is possible only because the company kept the **original values**. If it had kept only the sums, March could not be repaired.
