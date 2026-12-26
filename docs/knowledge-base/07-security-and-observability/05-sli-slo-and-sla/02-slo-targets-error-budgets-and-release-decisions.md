# How many mistakes are allowed?

"100%, of course!" says the boss. But this is the wrong answer. Ana's phone, her Wi-Fi and the mobile network fail far more often than 1 of 1,000 times. She would not notice the difference between 99.99% and 100%. But you would pay for it, and you could hardly ever change anything.

## A budget for mistakes

So the company chooses: **99.9% in 30 days**. Turn it around. One of 1,000 requests *may* be bad:

```text
3,000,000 requests × 0.1% = 3,000 bad ones are allowed
```

This is the **error budget**. It is like pocket money: you may spend it, but then it is gone.

What do you spend it on? A new version had a mistake: 1,200. A move to a new database: 500. A machine broke: 100. That makes 1,800, so 1,200 are left for the rest of the month.

Every further nine makes the budget ten times smaller. With the same traffic all day, and everything down, 99.9% is gone after about 43 minutes, and 99.99% after 4. In 4 minutes, nobody has even opened his laptop. So for 99.99%, the system has to repair itself. Does the page of a parcel need that? Hardly.

How do you find the number? Look at what you reach *today*, and at when people begin to complain. Begin a little below what you reach today. And the number in the contract (SLA) must be **lower** than your own goal. So you notice it yourself long before you have to pay.

## What the budget decides

Now it gets useful. Two groups usually quarrel. Some want new things every day, others want peace. The budget decides:

| Left in the budget | What we do |
|---|---|
| Much | Go on, new versions every day. Also try something risky |
| Little | Smaller steps: first 1% of the people, then all |
| Nothing | No new features. Only repairs, until it is better |

Everybody has to agree to this **before**, also the boss. On the day on which it happens, it is too late to discuss it.

There is also the opposite. If the budget is still full every month, you are too careful. You could change things more quickly, or save money on machines.

And one more thing: if a single evening costs the whole budget, find out why, before you go on. It would happen again next month.
