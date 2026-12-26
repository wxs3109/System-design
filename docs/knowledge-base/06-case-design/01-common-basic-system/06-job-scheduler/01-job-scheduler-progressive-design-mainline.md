# Job Scheduler: Progressive design

We follow one job, the morning mail of a newspaper. It is planned for 06:00 every day.

## One job from start to end

The newspaper tells us what to do and when:

```text
POST /jobs   {"when": "every day 06:00, Lisbon",
              "call": "https://news.example/send-mail"}
→ 201  job 7
```

We keep two tables. This is the most important decision in this design:

| Table | One row is | Example |
|---|---|---|
| `jobs` | the plan | job 7: every day at 06:00, call this address |
| `runs` | one planned time | run 9001: job 7, planned for 3 March 06:00, `WAITING` |

Why two? Because the plan stays, and every day has its own story. Yesterday was fine, today failed twice. If the newspaper asks "What happened on 3 March?", the answer is one row.

Then three programs work together:

```mermaid
flowchart LR
    A["API"] --> D[("jobs, runs")]
    S["Scheduler"] -->|"what is due?"| D
    S -->|"run 9001"| Q["Queue"]
    Q --> W["Workers"]
    W -->|"running, done"| D
    W -->|"send the mail!"| N["Newspaper"]
```

1. The **scheduler** asks the table all the time: "Which runs are due?" It finds 9001 and puts the number into the queue. It also writes the run for tomorrow.
2. A **worker** takes 9001, writes `RUNNING`, and calls the newspaper.
3. The newspaper answers "ok". The worker writes `DONE`.

Why is there a queue between them? Finding a job takes a millisecond, and doing it takes seconds. If the scheduler did the work itself, the next jobs would wait.

## Many jobs at the full hour

100 million per day are about 1,160 per second on average. But people love full hours. At 06:00:00, 100,000 runs become due together. So we build for the full hour, not for the average.

**Finding them.** One scheduler can take about 4,000 runs per second from one database. For 100,000 it would need 25 seconds. We have five.

So split the tables into **20 parts** by the job number. Each part has its own scheduler. Now each one has about 5,000 runs, and takes them in less than two seconds. The run and its job have the same job number, so they are in the same part.

**Doing them.** Each run takes about 5 seconds, but the worker mostly waits for the answer of the customer. So one machine can do 500 runs at the same time. For 100,000 runs we need 200 machines.

That is a lot for a peak of a few seconds. In the next minutes, most of them do nothing. Two ways to make it cheaper:

- **Ask the customer.** "Must it be exactly 06:00, or is it fine until 06:10?" Most jobs can wait. Spread over ten minutes, 100,000 runs are only 167 per second.
- **Start machines before the full hour.** We know the plan. At 05:55, the table already tells us how many runs will come at 06:00.

It is nice to say this in an interview: a scheduler is one of the few systems that can look into its own future.

## Between the table and the queue

The scheduler does two things: it puts 9001 into the queue, and it changes the row from `WAITING` to `QUEUED`. It can die between them. So which one comes first?

| First | Then it dies | Result |
|---|---|---|
| Change the row | The queue never gets 9001 | The row says `QUEUED`, and nobody will do it. **The mail is lost** |
| Send to the queue | The row still says `WAITING` | Another scheduler finds it and may send it again. **9001 can be in the queue twice** |

Losing is worse. So **send first, and then change the row**. Twice in the queue is not a problem, if only one worker can take it:

```sql
UPDATE runs SET status = 'RUNNING', try = try + 1, until = :in_two_minutes
WHERE id = 9001 AND status IN ('WAITING', 'QUEUED');
```

Two workers have 9001. The first update changes one row. The second changes none, because the status is `RUNNING` now. This worker throws its message away.

So the queue only says "please look at 9001". The **table decides** who may do it.

(You can also save a note in the same transaction as the change, and let a small program send it. This is the [outbox](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md). It also works, and needs one more table.)

What if the queue itself loses messages? Then 9001 stays `QUEUED`. So the scheduler also looks for runs that are `QUEUED` for more than ten minutes, and sends them again.

## When a worker dies or the call fails

At 06:00:02, the worker writes "running until 06:02:02" and calls the newspaper. As long as it works, it moves this end forward every 30 seconds. So a run of one hour is no problem.

**The worker dies** after ten seconds. Nobody moves the end any more. At 06:02:02, a scheduler sees: "running, but the time is over". It writes `WAITING` and "due in one minute". Then 9001 goes the normal way again, and another worker makes try number 2.

Perhaps the first worker had already called the newspaper. Then the newspaper gets a second call. We cannot prevent this. So we send the **run number** with every call. The newspaper remembers "9001 is done" and does not send the mail again.

**The first worker was only slow.** It wakes up and wants to write `DONE` for try 1. But the row is at try 2 already, so the change is [refused](../../../05-general-design-patterns/04-long-running-task-submission-and-execution/README.md#when-a-worker-gets-stuck).

**The newspaper answers with an error.** This is not the same as a dead worker:

| Answer | What we do |
|---|---|
| "I am busy", or no answer | Try again after 1 minute, then 5, then 30 |
| "This address does not exist" | Do not try again. It will not get better |

After the last try, the run gets the status `FAILED`, and it appears in a list for the newspaper. There is a button "run again", which makes a new try. Without this list, somebody has to find out at breakfast that there was no mail.

## Important jobs first

At 06:00, a big customer starts 80,000 reports. They are in the queue, and behind them is a job of a hospital: "remind the patients". It has to wait for all the reports.

A queue does not know what is important. So make **two queues**: high and low.

Now, should the workers always empty the high one first? Then on a busy day the low one never gets a turn. So give each queue its own workers: for example, 150 machines work for the high one and 50 for the low one. Do not lend all the machines of the high one, even if they have nothing to do. Otherwise the next urgent job has to wait again.

Two more jobs can block others:

- **One very big customer.** Allow each customer at most, for example, 5,000 runs at the same time. The others in the queue pass by.
- **Very long runs.** A run of one hour keeps a place for one hour. If all places are taken by long runs, nothing else moves. So long jobs get their own small group of machines.

In all three cases, the idea is the same: things that must not wait for each other need separate places.

## The whole picture, and what can break

| What breaks | What happens |
|---|---|
| One scheduler | Another one takes over its part of the table after some seconds. Nothing is lost, because the plan is in the table |
| A worker | Its time is over after at most two minutes. One minute later, the run starts again |
| The queue | Nothing starts for a while. Then the runs that are due are sent. Many start late |
| One part of the database | 5% of the jobs wait until a copy takes over |

After a long break, there is a danger. Two hours of jobs are due at once. Start the important ones first, and slowly. A check that runs every five minutes needs only **one** run now, not 24.

What do we watch? Mainly one number: **how late does a run start?** If 95% start within 5 seconds, all is well. If this number grows, we look for the reason: the schedulers, the queue, or too few workers.

### Say it in two minutes

> "I have two tables: the jobs, which are the plans, and the runs, one row for each planned time. Schedulers look for due runs and put their numbers into a queue. Workers take them and call the customer.
>
> The difficult moment is the full hour, with 100,000 runs. I split the tables into 20 parts by job number, with one scheduler for each. And I ask customers if their job may start a few minutes later.
>
> The scheduler sends first and then changes the row. So a run can be in the queue twice, but only one worker can change it to 'running'. The worker gets it for two minutes and extends that. If it dies, another one takes the run.
>
> So a run can happen twice, and never zero times. Every call has the run number, so that the customer can recognize it. High and low priority have their own queues and their own workers."
