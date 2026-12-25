# DLQ, Replay, Reconciliation and Verification

Retries solve most problems, and idempotency makes them safe. This lesson is about the rest: messages that never succeed, and work that disappears without an error.

## What belongs in a dead-letter queue?

The points service gets three messages that it cannot handle:

| Message | Reason | Where to |
|---|---|---|
| Order 501 | The customer has closed the account | Nowhere. It is an *answer*: save "no points, account closed" |
| Order 502 | The field `customer_id` is missing | Dead-letter queue. A person must look at it |
| Order 503 | The database was down, and all ten attempts failed | Dead-letter queue. It will succeed later |

The queue is for work that is *not decided*. Do not fill it with results that nobody likes.

To repair 502 and 503, somebody needs the original message, the error, the number of attempts and the time. And the queue needs an owner. Without one, it only hides the problem.

**Replay** means sending the messages again after the repair. Keep the original event number. With a new number, the inbox cannot recognize an order that got its points after all. Send slowly, a few at first, because the normal traffic needs the same database.

## Reconciliation catches failures that retries miss

Order 504 has no error at all. A bug in the sender did not create the event. The points service never heard of it, so there is nothing to retry and nothing in the dead-letter queue. Only the customer notices.

You find this only by comparing two sides that should agree. Here: yesterday's paid orders with the order numbers that the points service has saved. The paid orders are the authority. For each one that is missing, find out why, then send the event again.

Begin with a comparison that only reports. If it finds 3 differences in 100,000 orders, look at them. If it finds 40,000, the *comparison* is probably wrong, and an automatic repair would have done great harm.

## End-to-end case: News Feed posting

Go through one post and stop it at every step. What repairs each failure?

| Failure | Repaired by |
|---|---|
| Crash after saving the post | The outbox row. The relay sends it later |
| The relay sends twice | Unique key `(user_id, post_id)` in the feeds |
| A worker crashes in the middle of a batch | The queue sends the batch again. The same key protects |
| One shard is down for a minute | Retry with growing, random waits |
| A message cannot be read | Dead-letter queue, then replay with the original number |
| A bug skipped some followers | Comparison of feeds with posts and followers |

No single tool covers the whole table. That is the point of this topic: outbox, unique key, retry, dead-letter queue and comparison each close one gap. See [News Feed: Write Reliability](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/09-write-reliability.md#retry-and-dlq) and, for retries in several layers, [API Gateway: retry amplification](../../06-case-design/01-common-basic-system/02-api-gateway/04-timeout-retry-and-fault-degradation.md#retry-amplification).

## Retry and replay metrics

| Number | What to check first |
|---|---|
| Share of calls that are retries | It jumps from 1% to 20%: which service behind you has a problem? |
| How often a retry succeeds | Close to zero: is that service still down, or are you retrying final errors? |
| Same key with *other* content | Which client has a bug? |
| Age of the oldest payment that is still `PENDING` | Why is there still no answer? |
| Age of the oldest message in the dead-letter queue | Is somebody working on it? |
| Differences found by the comparison | Which step fails without an error? |

## Which faults to inject?

You believe that a repeated payment is safe. Prove it. Cause each failure on purpose in a test environment and count the effects:

1. The server saves the payment and then drops the connection. The client tries again. **One charge?**
2. Two requests with the same key arrive in the same moment. **One payment, and two equal answers?**
3. The points service crashes after the commit, before the confirmation. **20 points, not 40?**

Count at the *end* of the chain: charges at the provider, points in the account. The number of messages proves nothing.

## Recovery Checklist

- Who looks at the dead-letter queue, and who is told when it fills?
- Does a replay keep the original numbers, and can we stop it?
- Which side is right when two lists differ?
- Did we look at the differences before we repaired them automatically?
- When did we last cause a failure on purpose?
