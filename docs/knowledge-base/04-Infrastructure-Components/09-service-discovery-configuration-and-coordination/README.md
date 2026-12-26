# Service Discovery, Configuration and Coordination

A pizza delivery service has 12 services, and each runs on several machines. New machines come in the evening and go at night. So some small facts change all the time: where is the payment service now? How many orders may a driver take? Which machine does the nightly bill?

These facts are tiny, but if they are wrong, everything is wrong. This lesson is about where to keep them.

## Finding the other service

The order service wants to call the payment service. This has three machines now, and at 18:00 it will have eight. You cannot write the addresses into the program.

So there is a list, the **registry**:

| Service | Machine | Last sign of life |
|---|---|---|
| payment | 10.0.1.5 | 2 seconds ago |
| payment | 10.0.1.9 | 4 seconds ago |
| payment | 10.0.2.3 | **28 seconds ago** |

Each machine writes itself into the list when it is ready, and then says "I am still here" every 5 seconds. If it is silent for 30 seconds, it is taken off the list. This is **service discovery**.

So a broken machine can stay on the list for up to 30 seconds. The caller must be ready for that: if one machine does not answer, try another, as long as [trying again is safe](../../02-core-concepts/06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md).

And if the registry itself is down? Then use the last list that you know. Most of the machines on it are still there. An old list is much better than no list.

In many companies you never see this. In Kubernetes, you call the name `payment`, and the platform keeps the list behind it.

## Configuration without a restart

"A driver may take 3 orders at once." On a rainy evening, the team wants to change this to 5, now, without a new release of the program. So the number is not in the program. It is in a **configuration service**, and all machines read it from there.

This is comfortable, and dangerous. A mistake in the program reaches one machine after another. A mistake in the configuration reaches **all machines in seconds**. Somebody types 50 instead of 5, and one driver may suddenly get 50 orders at once.

So treat a setting like a new program:

1. **Check it.** The service refuses everything that is not between 1 and 10.
2. **Give it to one city first.** Look for ten minutes.
3. **Keep the old version.** Going back must be one click.

The machines do not all change in the same second. For a moment, some work with 3 and some with 5. Ask whether that is a problem. Here it is not.

If the configuration service is down, the machines go on with the last value. Passwords do not belong there. There are special stores for secrets.

## Evaluating a feature flag

A **feature flag** is a setting that says who sees a new function. The pizza service has built "gift wrap", and it is behind the flag `gift-wrap`. The new code is already on all machines, but first only a few people see it.

The rules are read from top to bottom, and the first one that fits decides:

| Rule | Now |
|---|---|
| 1. Emergency stop | Not pressed. If it is pressed, *everybody* gets "off" |
| 2. Single people | `u-9`, a tester: on |
| 3. Groups | Everybody in Canada: on |
| 4. Percentage | 10% of all the others: on |
| 5. Nothing fits | Off |

The emergency stop is at the top, so that nothing else can keep a broken function alive.

### A percentage that stays stable

How do you choose 10%? Not with a dice at every click. Then the button would come and go for the same person. Calculate it from the user instead:

```text
bucket = hash("gift-wrap" + ":" + user) mod 10,000       a number from 0 to 9,999
10% means: on, if the bucket is smaller than 1,000
```

The same user always has the same bucket, on every machine, and nothing has to be saved:

| User | Bucket | At 10% | At 20% |
|---|---:|---|---|
| `u-13` | 716 | On | On |
| `u-14` | 1,016 | Off | **On** |
| `u-5` | 3,690 | Off | Off |

From 10% to 20%, the limit goes from 1,000 to 2,000. New people come in, and nobody loses the button.

Why is the name of the flag in the hash? Without it, the same people would have the small numbers for *every* flag. They would get every unfinished function at the same time.

### Where to calculate it

Each server keeps all rules in its memory and gets new ones every 20 seconds or so. Asking another service at each click would be slow. It also means that the emergency stop needs up to 20 seconds.

The browser gets only the answer, `gift-wrap: true`, and not the rules. The rules may contain names of customers. And a flag is no protection: if something is forbidden, the server must check it, because a user can change everything in the browser.

When everybody has the function, **delete the flag** and the old code. Otherwise, you have 200 flags after two years, and nobody knows which ones matter.

## What a coordination store provides

Every night, *one* machine must make the bills. Three machines could do it, so that one can always replace another. But if two of them do it, the customers get two bills. Who does it tonight?

They ask a **coordination store**, such as etcd or ZooKeeper. It is a small database on three or five machines that always gives one clear answer. All three machines try to write the same line:

```text
"bill-maker" = machine A, valid for 15 seconds        only if the line is empty
```

A is first, and the others get "no". While A works, it makes the line valid again every 5 seconds. If A breaks, the line runs out after 15 seconds, and B can write its own name. Such a right with an end is a **lease**.

One trap is left. A stops for 20 seconds, perhaps because its memory is cleaned up. The lease runs out, and B begins. Then A wakes up and still believes that it is the boss. So every new boss gets a higher number and first tells it to the place where the bills are stored. From then on, that place refuses the lower one. This is the **fencing token** from [the lesson about leases](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/02-optimistic-lock-pessimistic-lock-and-lease.md).

Such a store is made for a few thousand tiny facts that change rarely. Do not put orders or log lines into it. It becomes slow, and then all services are in trouble at once.
