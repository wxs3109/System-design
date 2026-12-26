# Task Queues and Pub/Sub

A language school lets students upload a recording of their homework. A program then checks the pronunciation, and this takes 40 seconds. Nobody wants to look at an empty page for 40 seconds.

So the website only saves the recording, puts a note "check recording 812" into a **queue**, and answers at once: "We got it. The result comes soon." Other programs, the **workers**, take the notes out and do the work.

## Choose a model before a product

There are two different wishes, and they need two different things.

**One job, done by one of many.** Ten workers wait at the queue. Recording 812 should be checked once, and it does not matter who does it. This is a **task queue**.

**One piece of news, for everybody.** A student has paid. The mail program wants to send a receipt, the statistics want to count it, and the calendar wants to open the lessons. Each of them needs *its own copy*. This is **publish/subscribe**, or pub/sub:

```mermaid
flowchart TD
  P[Student has paid] --> T[Topic]
  T --> A[Copy for mail] --> A1[Mail program]
  T --> B[Copy for statistics] --> B1[Statistics]
  T --> C[Copy for calendar] --> C1[Calendar]
```

The website sends the news once and does not know who listens. If the statistics are down for an hour, their copies wait, and the mails still go out.

Two neighbours have their own lessons. If you want to read *old* news again, take an [event stream](../07-event-streaming-platforms/README.md). If one job has many steps and long waits, take a [workflow](../08-workflow-and-long-running-task-platforms/README.md).

## Delivery guarantees and order

A worker takes the note about recording 812. Then its machine loses power. Is the job lost?

### Acknowledgment and redelivery

No, because the queue does not throw the note away. It only hides it, for example for 2 minutes:

1. The worker takes the note. For the others, it is now invisible.
2. The worker does the work and **saves the result**.
3. Then it tells the queue: "done". This is the **acknowledgment**. Now the queue deletes the note.
4. If no "done" comes in 2 minutes, the note becomes visible again, and another worker takes it.

The order of 2 and 3 matters. If the worker said "done" first and then crashed, the job would be lost for ever.

But look at the other case. The worker saves the result and crashes *before* it says "done". The note comes back, and recording 812 is checked again. So **a job can be done twice**. This is normal for queues. It has the name **at-least-once**.

Checking a recording twice does no harm. Taking money twice does. So send a fixed number with each payment, and the payment company takes the money only once for each number. See [deduplication](../../02-core-concepts/06-idempotency-retry-and-deduplication/03-message-idempotency-deduplication-and-out-of-order.md).

How long should a note be hidden? Longer than the work takes. If the work takes 40 seconds and you hide it for 30, a second worker begins while the first is still busy.

### Order

With ten workers, note 5 can be finished before note 4. Most jobs do not care. If the order matters for *one* student, tell the queue to keep the order for each student. Notes of different students can still run side by side. An order for everything would mean one worker, one after the other.

## Backlog

On Sunday evening, everybody does the homework. 15 recordings per second arrive. There are 400 workers, and each needs 40 seconds, so together they do 10 per second.

| Time | Arrive | Done | Waiting |
|---|---:|---:|---:|
| 18:00 | 15 per second | 10 per second | 0 |
| 19:00 | 15 per second | 10 per second | 18,000 |
| After 19:00 | 4 per second | 10 per second | 6 fewer each second |

The waiting jobs are the **backlog**. At 19:00, a new recording waits 18,000 ÷ 10 = 1,800 seconds, half an hour. From 19:00 it gets better, and after 18,000 ÷ 6 = 3,000 seconds, or 50 minutes, the queue is empty.

This is what a queue is good at: a short storm becomes a longer wait, and nothing breaks. But if 15 per second came *all day*, the queue would grow for ever. Then you need more workers, or less work.

**Watch the age of the oldest job**, not only the number of jobs. "18,000 waiting" says little. "The oldest has waited 20 minutes" says what a student feels.

And before you add workers, ask what they use. If all of them write to one database that is already full, more workers make it slower.

## Delivery failures, overload and replay

Recording 900 is broken. The worker crashes each time it opens the file. The note comes back, the next worker crashes, and so on, all night. Such a job is called a **poison message**.

So the queue counts. After five tries, it puts the note aside into a second queue, the **dead-letter queue** (DLQ). The others go on.

But the student still waits for a result. A dead-letter queue solves nothing by itself. It only keeps the job until somebody looks. So you need three things:

1. An alarm if there is something in it.
2. Somebody who finds the reason. Here, the program did not know this file format.
3. After the repair, send the jobs again, **slowly**. 20,000 at once would be the next storm. And some of them may have been half done, so the worker must be able to do a job twice.

One failure is not poison. If the database is down for ten minutes, *all* jobs fail. Then do not try five times in five seconds and throw everything aside. Wait longer after each try.

## Per-host queues and duplicate checks

Sometimes the jobs are aimed at servers that are not yours. A university wants to find broken links. A program begins at the home page, opens every link, finds new links, and goes on. It meets many servers: the library, the physics department, and others.

With one queue and 50 workers, there is a problem. A page of the library has 300 links to other library pages. All 50 workers now ask the small library server at the same time, and it falls over.

### One queue for each server

So keep a queue of addresses **for each server**, and a list that says when each server may be asked again:

| Server | Addresses waiting | May be asked again at |
|---|---:|---|
| library | 300 | 10:00:02 |
| physics | 12 | 10:00:01 |

At 10:00:01, a worker takes physics off the list, so that no other worker can ask it. It loads one page and puts physics back, with a time 2 seconds after the answer. The library gets at most one request every 2 seconds, no matter how many workers you have.

This also tells you how long it takes. With 0.5 seconds for a page and 2 seconds of rest, 10,000 library pages need 25,000 seconds, about 7 hours. More workers do not help. More *servers* fill the gaps.

If a server answers "too many requests", give it a longer rest. And before you begin, read its file `/robots.txt`. There, the owner writes which pages programs should leave alone.

### Do not load a page twice

Thousands of pages link to the home page. So keep a list of the addresses that you have seen, and put an address into a queue only if it is new. First bring addresses into the same form, because these two are the same page:

```text
HTTPS://Library.Uni.example:443/Hours#friday
https://library.uni.example/Hours
```

The check and the entry must be [one step](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/01-concurrent-update-and-isolation-level.md), or two workers both find it "new".

How large is the list? 5 million addresses of 80 bytes are 400 MB. A database can do this easily.

With *billions* of addresses, the list gets too large for the memory. Then a **Bloom filter** helps. It needs only about 10 bits for each address, but it is sometimes wrong, and only in one direction:

| It says | It means |
|---|---|
| "New" | The address is surely new |
| "Seen" | Probably seen. But about 1 of 100 *new* addresses gets this answer, too |

So about one new page in a hundred is missed. For a search engine, this is fine. For 5 million addresses, use the exact list.
