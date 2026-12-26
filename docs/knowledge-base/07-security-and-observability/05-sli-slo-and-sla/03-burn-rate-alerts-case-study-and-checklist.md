# When to call somebody, and your turn

The budget is 3,000 bad requests for 30 days. It is 03:00 at night, and something is failing. Should somebody be woken up?

## How fast is it burning?

"Call when the budget is empty" is too late. "Call at each mistake" is too often. So ask: **how fast** is the budget going?

If it is used up in exactly 30 days, call this speed 1. This is fine. (We assume here that every hour has the same number of requests.)

At 03:00, 2% of all requests fail. Allowed are 0.1%. So:

```text
2% ÷ 0.1% = speed 20
30 days ÷ 20 = 1.5 days, and everything is gone
```

This is called the **burn rate**. It tells you how much of a hurry you are in:

| Speed | The budget is gone after | What to do |
|---|---|---|
| 1 | 30 days | Nothing |
| 3 | 10 days | Somebody looks at it during the day |
| 20 | 1.5 days | Wake somebody up |

A usual rule is: call if the speed of the last hour was more than **14.4**. At 14.4, one hour costs 2% of the budget of the whole month.

But one hour is long, and there is another problem. The mistake is repaired after 50 minutes, and the "last hour" still looks bad for a long time. So the alarm goes on. This is why two times are looked at together: the last *hour* **and** the last *5 minutes*. The hour says that it is serious. The 5 minutes say that it is **still** happening. When it is repaired, the alarm ends within some minutes.

And at night, there are only 20 requests in an hour. One mistake is 5%, which is speed 50! Nobody should be woken up for that. So also ask for a smallest number, for example at least 10 bad ones.

## Your turn: the bus app

Take 15 minutes. An app shows when the next bus comes. The buses send their position every 20 seconds. 6 million requests per month. The city pays for it.

## Self-check

1. Write two sentences that say what "good" is.
2. Choose a goal. How many bad answers are allowed in a month?
3. A new version has a mistake: for 2 hours, 30% of the answers were bad. In this time, there were 20,000 requests. How much of the budget is left?
4. This is on the 12th of the month. What do you do with the new versions for the next days?
5. Which number do you write into the contract with the city?

## Answers

1. "The app gets the times for a bus stop within 1 second, without an error." And: "The position of the bus is not older than 1 minute."
2. 99.8%, because it is a help and not a rescue service. 6,000,000 × 0.2% = 12,000.
3. 20,000 × 30% = 6,000 bad ones. So half is gone, and if there was nothing before, 6,000 are left.
4. Go on, but in small steps: first 1% of the people for an hour. And find out why the mistake reached everybody at once.
5. Lower than your own goal, for example 99.5%.
