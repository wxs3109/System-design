# Runtime Correctness: Ordering, Backpressure, Retry and Observability

The design works on a quiet day. Now the storm comes: messages arrive in the wrong order, some fail, and the queue grows. This lesson takes these problems one by one.

## Ordering within an entity

Ana submits claim 17 (version 1), corrects the address (version 2) and withdraws the claim (version 3). Each message contains the whole state. Version 3 ("withdrawn") is saved first. Then version 2 arrives late and overwrites it: "active, new address". Now the repair company drives to a house where nobody needs it.

You do not need an order for *all* claims. Ana's and Ben's claims have nothing to do with each other. You need it inside one claim. So send all messages with the same key to the same partition:

$$
partition = hash(claim\_id) \bmod N
$$

That is a good start, but the order can still break:

| How | Example |
|---|---|
| A retry comes late | Version 2 fails and is tried again after version 3 |
| Parallel work | One worker handles two messages at once, and the second finishes first |
| $N$ changes | With 16 instead of 12 partitions, version 3 goes to another partition and overtakes version 2 |

So the *receiver* checks as well, with the version number:

- The message contains the **whole** new state: accept it if its version is higher, otherwise ignore it.
- The message contains only a **change** that builds on the one before ("raise the estimate by 10%"): apply it only if it is exactly the next version. If version 2 is missing, wait for it or read the full claim from its owner.
- The changes do **not** depend on each other ("add 20 points"): any order is fine, but each must count exactly once.

Do not use the time for this. Two servers' clocks differ, and two changes can have the same time.

## Classify failures before retrying

"Try again" helps in one case, does nothing in the second and does harm in the third. First ask what kind of failure it is:

| Failure | Example | What to do |
|---|---|---|
| Temporary, and nothing was done | The connection was refused | Try again, later and later |
| Overload | `429`: too many requests | Slow down. Respect the `Retry-After` time |
| Final | The customer does not exist | Do not retry. Save the reason |
| Broken message | A required field is missing | Do not retry. Put it aside for a person |
| Unknown | The payment call timed out | Ask for the result first. Retry only if the other side promises to act once per key and still remembers this key |

An error such as `503` often means "nothing was done", but it does not promise that. If a repetition would do harm, treat it as unknown.

When you do retry, raise the upper limit of the wait after each attempt, and add chance. If 10,000 messages fail together and all wait exactly two seconds, they all come back together. So let the limit be 1, 2 and then 4 seconds, and let each message pick a random time below it. After a fixed number of attempts, give up and put the message aside.

## When to acknowledge a message

After the result is saved, as the [last lesson](03-reliable-delivery-success-boundary-and-consistency.md#commit-the-effect-before-acknowledging-delivery) showed.

Be careful with long work. The photo check takes 90 seconds, but the queue waits only 30 for the "done". Then it gives the task to a second worker. So extend the time while you work.

## Dead-letter queues and safe replay

The check of claim 21 always fails, because the service that knows its region has been down since noon. Without a limit, a worker tries for ever and other claims wait behind it. After five attempts the message moves to a **dead-letter queue** (DLQ), and the others go on. A message that nobody can read goes there at once.

Somebody must own this queue and get an alarm. Before you send messages back, repair the cause. Then start with ten, look at the results, and continue slowly.

## Backpressure and backlog drain time

Normally 20 claims arrive per second, and all workers together can finish 80 per second. During the storm, 200 arrive per second for two hours:

$$
(200-80)\times7{,}200=864{,}000\text{ waiting claims}
$$

Then the storm ends. How long until the queue is empty? Not $864{,}000/80$, because 20 new claims still arrive every second:

$$
T_{drain}=\frac{B}{\mu-\lambda}=\frac{864{,}000}{80-20}=14{,}400\text{ s}=4\text{ hours}
$$

$B$ is the number of waiting items, $\mu$ the speed of the workers and $\lambda$ the arrival rate. And if the claims are handled in the order of arrival, the last one of the storm waits $864{,}000/80=10{,}800$ seconds, or three hours. Is that acceptable? This is a business question, and you can now ask it with a number.

If the answer is no:

1. **Add workers,** until something else is full. The database, for example, has a limit too.
2. **Do the important things first.** An open roof before a scratched window. Give each group its own queue, so that one cannot block the other.
3. **Do less.** If a claim was corrected three times, check only the newest photos.
4. **Say it early.** When the queue has reached its limit, tell new customers "please try again later" or "the check takes until tomorrow", *before* the disk is full. Never drop a claim silently.

## Resource allocation during backlog recovery

After the storm there are two kinds of work: new claims and old ones. If the workers take the oldest first, a new claim right after the storm waits three hours, too. If they take the newest first, the old ones get only the time that is left over.

So divide the workers, for example 70% for new claims and 30% for old ones, and let each group borrow what the other does not use. Otherwise most of the 70% stands idle: the 20 new claims per second need only 25% of the workers.

## End-to-end observability

Ana's request was finished after 200 ms, and its trace looks perfect. But her photos have been waiting for an hour. The normal request monitoring cannot see that. Measure at every station:

| Station | Number to watch | If it grows, ask first |
|---|---|---|
| Outbox | Age of the oldest row that was not sent | Is the relay running? |
| Queue | Age of the oldest message | Are the workers running, and are they fast enough? |
| Workers | Failures by kind, retries | Which service behind them fails? |
| Dead-letter queue | Number and age | Is somebody working on it? |
| Whole path | Time from "claim saved" to "check finished" | Ana is waiting. At which station? |

Set the alarm on what users feel. "The oldest urgent claim has been waiting for more than ten minutes" is better than "more than 10,000 messages". During a storm 10,000 can be normal, and on a quiet night 50 can mean that all workers are dead.

Put the `trace_id` into the message. Then you can still find out where claim 17 got stuck.

## Operational readiness checklist

- [ ] The same message twice: no second payment, email or repair job.
- [ ] A broken message: the others continue.
- [ ] Every error kind has a rule. Retries have a limit and a random wait.
- [ ] Workers off for one hour: we know how long catching up takes, and we have tried it.
- [ ] The dead-letter queue has an owner.
- [ ] An alarm watches the *age* of work, not only the number.
