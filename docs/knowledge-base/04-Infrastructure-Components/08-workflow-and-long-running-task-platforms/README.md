# Workflow and Long-Running Task Platforms

Ana wants to rent a flat through a website. After her click, many things must happen:

1. Check her documents, with another company. This takes minutes or hours.
2. Send her the contract.
3. **Wait for her signature, up to 7 days.**
4. Take the deposit.
5. Order the keys.

If she does not sign in 7 days, the flat must become free again.

## When a queue is not enough

You can build this with a [queue](../06-task-queues-and-pub-sub/README.md). Each step puts the next one into a queue. A column in the database says "waiting for signature". A program looks every hour for contracts that are too old.

After a year, the logic is in five programs, three queues and one hourly job. Then Ana calls: "What about my flat?" Nobody can say where her case is now.

A **workflow platform** keeps this in one place. You write the steps one after the other, as in a normal program:

```text
check_documents(ana)
send_contract(ana)
signed = wait_for_signature(up to 7 days)
if not signed: release_flat(); stop
take_deposit(ana)
order_keys(ana)
```

The platform remembers for each case which steps are done. The program can be restarted in the middle, and the case goes on where it was.

| What you need | Take |
|---|---|
| The answer comes in a moment | A normal call |
| One job in the background | A queue |
| Many steps, long waits, "where is it now?" | A workflow platform |

Well-known products are Temporal and AWS Step Functions.

## Workflow state, activities and timers

How can a program wait for 7 days? No program really runs all that time. The platform writes a diary for each case:

```text
case ana-88
1  check_documents   done, result: ok
2  send_contract     done
3  waiting for a signature, until 14 March, 12:00
```

Now it stops, and nothing uses a processor. When Ana signs, the website sends the message "ana-88 is signed" to the platform. It wakes the case up, reads the diary, and goes on with step 4. If nobody signs, the clock wakes it on 14 March.

So there are two parts. The **platform** keeps the diary and the clocks. Your own programs, the **workers**, do the real steps. One such step is called an **activity**.

### A step can still run twice

The worker takes the deposit of €1,500 and crashes before it can say "done". In the diary, step 4 is open. So the platform tries it again, and Ana pays twice.

The platform cannot know better. It sees only that no answer came. This is the same as with a queue, and the medicine is the same: send a fixed number with the payment, for example `ana-88-deposit`. The bank sees the number for the second time and does not take the money again. See [idempotent APIs](../../02-core-concepts/06-idempotency-retry-and-deduplication/02-idempotent-api-and-external-side-effect.md).

And say for each step what to do when it fails:

| What went wrong | What to do |
|---|---|
| The bank does not answer | Try again after 10 seconds, then 20, then 40 |
| The card has expired | Do not try again. Ask Ana for another one |
| The keys cannot be ordered, but the deposit is paid | Give the money back and release the flat |

The last line is not an "undo" button. You must write the step "give the money back" yourself. This is a [saga](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/03-local-affairs-2pc-and-saga.md).

### What does the website say to Ana?

It cannot wait for 7 days with an open page. It answers at once: "We have your request, number 88." With this number, she can always look: "waiting for your signature". Answer only *after* the platform has written the case down. Otherwise, you promise something that may be lost.

## Versioning and upgrades

On 10 March, you want to add a step: after the signature, check the bank account. But 600 cases are in the middle, and some of them have the signature behind them.

A normal program is simply replaced. Here, the platform wakes up an old case and goes through its diary with the new program. The diary of one case says "signature, deposit". The new program expects "signature, bank check, deposit". The two do not fit together, and the case stops with an error.

The simplest way out: **old cases finish in the old version, and new cases start in the new one.** Keep the old version for as long as there are cases that use it. Here, that is a bit longer than 7 days. Then delete it.

So do not write workflows that live for ever. A case that ends after two weeks lets you clean up after two weeks.
