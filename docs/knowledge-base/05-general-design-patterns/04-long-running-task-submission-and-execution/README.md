# Long-Running Task Submission and Execution

A customer has made a photo book on a website: 80 pages, 300 photos. After the click on "order", a program must make the file for the printer. This takes ten minutes, and nobody looks at an empty page for ten minutes.

## Say yes, then do the work

1. The **website** saves "book 55: waiting" and answers with the number 55.
2. A program in the background, the **worker**, takes book 55, writes "running", and makes the file.
3. Meanwhile, the **browser** asks every few seconds: "How is 55?" The answer is, for example, "page 34 of 80".
4. The worker saves the file. Then it writes "done" and where the file is.

The answer in step 1 has its own HTTP code: `202 Accepted`. It means "I have your order, and it is not done yet".

**When may the website say yes?** Only after "book 55" is saved. If it answers first and then stops, the customer waits for a book that nobody knows about.

**What if the answer gets lost?** The customer clicks again. So the browser makes one key for this order and sends it with both clicks. The website finds the key, sees that there is already a book 55, and gives the same number back. The result is one book and not two. See [idempotent APIs](../../02-core-concepts/06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md).

**How does the worker find the book?** The simplest way: it looks into the table for "waiting". This is enough for many systems. With a lot of work, take a [queue](../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md), and use an [outbox](../03-reliable-event-publishing-path/README.md), so that the book and the note "put 55 into the queue" are saved together.

## When a worker gets stuck

The worker writes "book 55: running", and then its machine loses power. Now the book is "running" for ever.

So a worker takes a book only **for a time**: "running, worker A, until 10:05". While A works, it moves this end forward every minute. If A dies, the time runs out, and worker B takes the book. Such a right with an end is a [lease](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md#leases-and-renewal).

### Alive, but it does not get on

Photo 120 is broken, and the program hangs. But another part of it still moves the end forward, hour after hour. "Alive" does not mean "getting on".

So also watch the **progress**. If it says "page 34" for ten minutes, stop it and try again. After three tries, write "failed" and tell the customer.

### Two workers for one book

Worker A was not dead, only very slow. Its time ran out, and B began again. Now A finishes and wants to write "done".

Each try gets a number. A had try 1, and now the book is at try 2. So A's change finds no row, because `try` is 2 now:

```sql
UPDATE books SET status = 'done', file = 'a-55.pdf'
WHERE id = 55 AND try = 1 AND status = 'running';
```

A's file is not used. Only B can finish the book.

### The customer cancels

You cannot simply stop a program in the middle of a page. So the website writes "please stop" into the row. After each page, the worker looks at the row, stops, and writes "cancelled".

And if the worker finishes at the same moment? Then the row decides. Either it changes from "running" to "please stop", or from "running" to "done", but not both. If "done" was first, the customer reads: "Sorry, your book is already finished."

## Finding work that is due

Some work must start later. A company has parcel lockers. If nobody takes a parcel out within 48 hours, the locker must be opened for others. How does the program notice that the time has come?

Each planned job is a row with a time, `due_at`. A program, the **scheduler**, asks again and again:

```sql
SELECT run_id FROM runs
WHERE status = 'WAITING' AND due_at <= CURRENT_TIMESTAMP
ORDER BY due_at LIMIT 200;
```

With an index on `(status, due_at)`, this is fast. Ten million jobs for next week cost nothing, because the database does not look at them.

Then the scheduler takes each job:

```sql
UPDATE runs SET status = 'STARTED' WHERE run_id = 812 AND status = 'WAITING';
```

If the customer took the parcel out a moment ago, the row says "CANCELLED", and the update changes nothing. And if two schedulers want the same job, only one of them gets it.

### 24,000 jobs at the same second

Every Monday at 06:00, the company tests all 24,000 lockers. One scheduler takes 200 jobs in 50 ms, so 4,000 per second. It needs 6 seconds to take them all, and the last tests are a few seconds late. Here, this does not matter.

If it did, you could use four schedulers. But then all four would ask for the oldest rows and get the *same* ones. So give each of them its own quarter of the jobs, for example by the last digits of the number. Or simply spread the tests over ten minutes.

### Can a queue do this?

Some queues can hide a message for a time. This is good for "try again in 30 seconds". For 48 hours it is not so good. Many queues cannot wait that long, and you often cannot take the message out again when the customer comes.

## Late jobs and recurring jobs

The scheduler was down for 20 minutes. What now?

Nothing is lost. The same question, "what is due?", now finds everything that should have started in these 20 minutes. But do not start it all at once, and decide for each kind of job what "late" means:

| Job | When it is late |
|---|---|
| Open the locker | Do it anyway |
| Send a reminder "today is the last day" | If the day is over, skip it |
| Check every 5 minutes if the lockers are online | Four checks were missed. Do only **one** |

### Every Monday at 06:00

Keep the rule in one table, and each planned time as its own row in another:

| job | planned for | status |
|---|---|---|
| locker test | Monday 2 March, 06:00 | DONE |
| locker test | Monday 9 March, 06:00 | WAITING |

Three things often go wrong here:

- **Two schedulers make the same row.** Let `(job, planned for)` be unique. Then the second row is refused.
- **The time moves.** If the next test is "7 days after the last one *ended*", and a test takes 10 minutes, the test starts an hour later after six weeks. Always count from the *planned* time.
- **Summer time.** 06:00 in Lisbon is not the same moment in winter and in summer. So save "06:00, Lisbon", and not only a time in UTC.
