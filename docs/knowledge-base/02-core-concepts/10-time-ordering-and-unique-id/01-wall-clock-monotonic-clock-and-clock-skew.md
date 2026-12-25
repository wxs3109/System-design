# Wall Clock, Monotonic Clock and Clock Skew

## Choosing a clock for the task

A program measures how long a request takes. It reads the time before and after:

| | Clock on the server |
|---|---|
| Request starts | 12:00:00 |
| Request ends, 5 seconds later | 11:59:35 |
| "Duration" | **−25 seconds** |

What happened? The clock was 30 seconds fast, and in the middle of the request it was corrected. The program used the wrong kind of clock. Every computer has two.

### Wall Clock

The **wall clock** says what time it is: `2026-08-13T10:00:00Z`. It is compared with other clocks over the network and corrected, so it can jump, also backward. Use it for everything that people read, and for times that several machines exchange: "created at", "the sale starts at 10:00".

### Monotonic Clock

The **monotonic clock** is like a stopwatch. It says only how much time has passed since some starting point, and it never goes backward. Use it for "how long": durations, timeouts, waiting times.

Its number means nothing on another machine, because every machine started at a different moment.

**"When?" → wall clock. "How long?" → monotonic clock.**

## Why wall clocks are unreliable for timeouts

A timeout is a "how long" question. If you write "stop when the wall clock shows 12:00:03", and the clock goes back by 30 seconds, the request may wait 33 seconds instead of 3.

It is harder when a request goes through several servers, because you cannot send a monotonic time. Send what is *left*:

| Server | Receives | Uses, by its own stopwatch | Sends on |
|---|---|---|---|
| Gateway | 3,000 ms | 200 ms | 2,800 ms |
| Order service | 2,800 ms | 500 ms | 2,300 ms |
| Payment service | 2,300 ms | | |

Nobody has to compare clocks. The travel time in the network is not counted, so subtract a little for it.

## How clock skew changes system behavior

Two servers never show exactly the same time. The difference is called **clock skew**. It is often a few milliseconds, but if the correction fails, it can grow to seconds or minutes without anybody noticing.

Suppose server B is 10 seconds ahead of server A:

| Situation | What goes wrong |
|---|---|
| A job is lent until 10:01:00 | B thinks that it has ended 10 seconds too early and starts the same job |
| "The later change wins" | B's changes win against changes that A made up to 10 seconds *later* |
| A token is valid until 10:15 | B refuses it at 10:14:50 |
| You read the logs of both | The answer seems to come before the question |

So do not build a rule on "the clocks are equal". For a borrowed job, let *one* service decide when it ends, and protect the result with a [fencing token](../09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md#fencing-stale-workers).

## Event time, ingestion time and processing time

A runner's phone has no network in the forest. She runs from 9:00 to 10:00, and the phone sends everything at 12:00. A slow worker handles it at 12:05. How many people were running between 9 and 10?

| Time | Here | Good for |
|---|---|---|
| **Event time:** when it happened | 9:30 | Statistics about the real world |
| **Ingestion time:** when we received it | 12:00 | "Is a source late?" |
| **Processing time:** when we handled it | 12:05 | "Are our workers slow?" |

If you count by processing time, she appears at noon, and the chart is wrong. If you count by event time, you must decide how long to wait for late data. For example: show the number for 9 to 10 at 10:05 as "provisional", and correct it until midnight.

Remember that event time comes from *her phone*, and its clock may be wrong or changed on purpose.

## Correct use of timestamps

A timestamp is good for showing, sorting roughly, and deleting old data. It is *not* good for two other questions. "Are these two messages the same?" Use a unique number. "Which change is newer?" Use a version. And earlier does not mean "the reason": see the [next lesson](02-event-ordering-and-logical-clock.md).

## Enforcing an operation deadline across workers

A user asks for an export and gets the promise "ready or cancelled within 30 minutes". The first worker fails after 20 minutes. How much time has the second one? **Ten minutes, not 30.**

So save the *absolute* end when the request is accepted: `deadline = 10:30:00`. Waiting in the queue counts, too, and no retry changes it. A worker that takes the job at 10:20 calculates "10 minutes left" once and then measures with its own stopwatch.

This is one place where a wall clock is used by several machines. If they differ by a second, it does not matter for 30 minutes. See [one operation, multiple attempts](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/08-from-item-to-operation-define-how-to-become-a-run.md#one-operation-multiple-attempts).

## Observability considerations

- **Measure the skew** of every server, and raise an alarm if it is larger than your design allows.
- **In logs and traces, save both:** the time of the start and the duration from the monotonic clock.
