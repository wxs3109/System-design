# Read Scaling and Derived Read Models

A job site has 2 million open jobs. Employers add about 5 jobs per second. People who look for work send 8,000 requests per second, but the database can answer only 3,000.

So writing is easy, and reading is the problem. There are three kinds of help. They cost very different amounts, so begin with the cheapest.

## Which help do you need?

Do not ask "how do I scale the database?" Look at what people do:

| What people do | Why it is slow | What helps |
|---|---|---|
| "All jobs of company 12, newest first" | The database looks through 2 million rows | An **index** |
| Open the page of job 5012 | Each read is fast. There are just too many | **Replicas**, or a cache |
| "Nurse, near Lyon, part-time" | Words, distance and filters at the same time. Even with good indexes, it takes too long | A **copy in another form**, here a search index |

An index is one line of work, so look at the slowest queries first. Sometimes one missing index is the whole problem.

Each copy costs more. You must keep it up to date, and it can be wrong. So for each copy, be able to name the question that needs it.

## Scaling reads with replicas

A **replica** is a full copy of the database that takes over every change. The first database, the **primary**, gets all the writes. The replicas share the reads.

How many? With three replicas, each gets 8,000 ÷ 3 = 2,667 requests per second. That is under 3,000, so it works. But if one breaks, the other two get 4,000 each, and they are too slow. So take **four**.

### "Where is my job?"

A baker writes a job offer and clicks "save". The next page shows the list of all their jobs, and the new one is missing. The page came from a replica that was 2 seconds behind. The baker writes the job a second time.

| Way out | Good | Not so good |
|---|---|---|
| For 10 seconds after a save, this baker reads from the primary | Very simple | Not enough if a replica is a minute behind |
| The save returns a number, for example "change 90,412". The next read takes a replica that already has this change, or else the primary | Always right | More work |

Only the baker needs this. A nurse who looks for work does not notice 2 seconds. See [read your own writes](../../02-core-concepts/03-cap-and-consistency-model/03-consistency-model-and-session-guarantee.md#read-your-writes).

One warning. If all replicas are down, do not send 8,000 requests to the primary. It can do 3,000, and then the employers cannot save anything either. Let a part through, and tell the others to try again later.

## Building a query-specific view

For "nurse, near Lyon, part-time", you need a search index. It is a copy in another form: for each word, it has a list of the jobs. A small program builds it from the changes in the database:

```mermaid
flowchart TD
  E[Employer saves a job] --> D[Database]
  D -->|changes| P[Small program]
  P --> I[Search index]
  S[Person searches] --> I
```

**The database is right, and the index is only a copy.** Nobody corrects a job in the index. If something is wrong there, correct the source or the program.

The index is a few seconds behind. So a search can still show a job that was filled a moment ago. That is fine, as long as the primary database is asked when somebody clicks "apply". It knows that the job is no longer open.

### When the copy is wrong

One day, somebody notices that part-time jobs from June are missing. The small program had a mistake in June. It read these changes, did nothing, and went on. No message is waiting, and every light is green. You only find this if you **compare the index with the database**.

Now build a second index beside the first:

1. Remember where you are in the list of changes, for example at 90,000.
2. Copy all 2 million jobs from the database into the new index.
3. Apply all changes since 90,000. If a job comes twice, the newer version wins.
4. Compare the new index with the database.
5. Let the search use the new index. Keep the old one for some days.

While you build, people go on searching in the old one. And all this works only because the database still has everything.
