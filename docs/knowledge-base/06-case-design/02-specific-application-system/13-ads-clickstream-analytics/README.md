# Counting clicks on ads

A shoe company pays 20 cents for each click on its ad. At the end of the day, it gets a bill, and during the day it wants to see a chart. This is one page about the hard part. You do not need to practice this case.

**The task:** 10,000 clicks per second. The chart may be a minute behind. The bill must be right.

## Which minute does a click belong to?

Each click is an event in an [event stream](../../01-common-basic-system/11-message-queue-event-stream/README.md). A program reads them and counts for each ad and minute:

| ad | minute | clicks |
|---|---|---|
| shoes-7 | 17:02 | 310 |
| shoes-7 | 17:03 | 295 |

Ben clicks at 17:02:58. His train goes into a tunnel, and the event reaches us only at 17:04:10. Which minute does it belong to? To **17:02**, because that is when he clicked. So count by the time in the event, not by the time when it arrives.

But then: when is 17:02 finished? One never knows it for sure. So the chart shows at once what is there, and the number for 17:02 may still grow for two minutes. At 17:05:00, it is finished. What comes even later is counted for the bill, but the chart does not change any more.

## Count each click only once

The telephone gets no answer and sends the click again. Then the company would pay twice. So each click has a number that the telephone makes, and the program remembers the numbers of the last hour. A number that it already knows is not counted.

If the *program* breaks and reads the last events again, the counts must not grow twice either. So it saves the counts and its place in the stream **together**, in one transaction.

## Two ways to the number

All events are also saved in cheap storage. In the night, a second program counts the whole day again: each click number once, with all late clicks and without the clicks of robots. **The bill uses this number.** The quick count is only for the chart. If the two are far apart, something is broken, and somebody gets a message.

**What to remember:** count by the time of the click. The quick number is for looking, and the slow one is for paying.
