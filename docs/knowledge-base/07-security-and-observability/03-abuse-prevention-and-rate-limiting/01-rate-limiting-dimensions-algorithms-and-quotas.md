# How much is allowed?

The dating app decides: "Nobody may ask for more than a few codes." Now it has to say what "nobody" means. This is harder than it sounds.

## Whom do you count?

| Count for each | What goes wrong |
|---|---|
| Phone number | The program uses 200,000 different numbers, one time each |
| Internet address (IP) | The program uses many addresses. And a school with 900 pupils has only *one*, so you block all of them |
| Account | There is no account yet, it is just being created |
| All together | At 20:00, many real people come, and they are refused |

No single one is enough. So use **several at the same time**, and each one is for something else:

- For each phone number: 3 codes per hour. This protects the owner of the number from a hundred messages.
- For each address: 50 per hour. This stops the simple programs, and a school still gets through.
- For each country: 2,000 per hour. If there are suddenly 40,000 for a country where you have few customers, something is wrong.
- All together: 300 dollars per day. Then somebody gets a call.

A request must pass all of them.

For an API with paying customers, it is simpler. There, count **for each customer**, because each request carries his key.

## Token bucket and sliding window, step by step

How do you count "at most 10 per minute"? The simple way is a counter that begins at 0 every minute. But somebody sends 10 at 12:00:59 and 10 more at 12:01:00. That is 20 in two seconds, and the counter finds it perfectly fine.

**Token bucket.** Each customer has a bucket with room for 10 tokens. Every 6 seconds, a new one falls in. Each request takes one. If the bucket is empty, the request is refused.

| Time | What happens | Left in the bucket |
|---|---|---|
| 12:00:00 | The bucket is full | 10 |
| 12:00:01 | 10 requests at once, all allowed | 0 |
| 12:00:02 | 1 request: refused | 0 |
| 12:00:06 | A token falls in | 1 |
| 12:00:07 | 1 request: allowed | 0 |

So a short rush is fine, and over a longer time it is 10 per minute. You need only two numbers per customer: how many tokens, and when you last looked. This is why most systems use it.

**Sliding window.** Look back one minute from *now*, and count. This is exact, but you must remember the time of each request. There is a cheaper way with two counters, which is nearly right. It is 12:01:15. In the last whole minute there were 8 requests, and in this one 5 so far. Of the last whole minute, three quarters still count: 8 × 0.75 + 5 = 11. That is more than 10, so refuse.

Usually, take the bucket. If there must really never be more than 10 in any minute, look back and remember the time of each request.

How to build this for many machines is the case [rate limiter](../../06-case-design/01-common-basic-system/04-rate-limiter/README.md).

## Per minute, per month, and when the counter is gone

These two look the same, but they are not:

| | "100 per minute" | "50,000 per month" |
|---|---|---|
| Why? | So that the servers survive | Because the customer has paid for it |
| Name | Rate limit | Quota |
| A small mistake | Nobody notices | Is on the bill |
| Where is it counted? | In memory, quickly | Saved for good, and checked again |

So a counter in Redis is good for the first one. For the second one, write down each use, and add it up.

**And if the counter does not answer?** There are two ways. *Fail open*: let everybody through. *Fail closed*: let nobody through. Ask what is worse:

- **Looking at profiles.** Let them through. A short time without a limit is better than an empty app.
- **Sending SMS.** Do not let them through, or only very few for each machine. Each one costs money. And perhaps somebody has broken the counter on purpose.

When you refuse, say it clearly: status `429` if somebody asked too often, and `503` if your counter is down. Add `Retry-After: 30` to both. Then a good program waits and does not try again at once.
