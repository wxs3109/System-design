# Metrics Monitoring: progressive design

## A million points per second

One point is very small:

```text
cpu_busy {server="web-17", region="eu"}    17:02:30    0.63
└── this is one line in a chart ──────┘    time        value
```

Name and labels together are one **series**. We have 20,000 × 500 = 10 million of them. Each gets a new point every 10 seconds.

In a normal table, a point with name, labels, time and value needs more than 100 bytes. One million per second are 100 MB per second, or 130 TB in 15 days. And a million single inserts per second are too much for a normal database.

But look at the points of *one* series:

| time | value |
|---|---|
| 17:02:30 | 0.63 |
| 17:02:40 | 0.63 |
| 17:02:50 | 0.64 |

The time is always 10 seconds more. The value is nearly the same. So do not save the points, save the **changes**: "again +10 seconds, again the same". This needs only about 2 bytes for each point. And the long name is saved once for the series, not with every point.

```text
1 million × 86,400 × 15 days × 2 bytes ≈ 2.6 TB
```

2.6 TB instead of 130 TB. For this, the points of a series must lie next to each other. So collect them in memory for two hours, and then write each series as one block to the disk. In case the machine breaks, the points also go at the end of a log file.

This also makes a chart fast. "`cpu_busy` of web-17, last 6 hours" is one series with three or four blocks.

A few machines share the 10 million series. Each series is on two of them, so all together they need 5.2 TB.

## The label that breaks everything

A programmer has a good idea: "Let us count the errors **for each customer**." So there is a new label:

```text
errors {server="web-17", customer="4711"}
```

The shop has 2 million customers. Before, there were 20,000 series for `errors`. Now each server can see each customer. If a server meets only 1,000 of them, there are 20,000 × 1,000 = **20 million new series**. That is more than everything we had before, because of one line of code.

Each series needs a place in memory and in the index, even if it gets a single point. So the memory is full, and the monitoring breaks for the *whole* company.

So watch the number of series, not only the number of points:

- A label may only have **few different values**: server, region, status code. Never a customer, an order or an address.
- There is a **limit for each team**, for example 200,000 series. If a team goes over it, new series are refused, and the team gets a message. The others notice nothing.
- "Which customers had errors?" is a question for the [logs](../../../07-security-and-observability/README.md), not for the metrics.

## One year, and the call at night

**A year.** Exact points of a year would be 63 TB. But who wants to know what happened at 14:03:20 last April? For old data, one point per hour is enough. So a program calculates for each hour: the smallest, the largest, the sum and the number. (With sum and number, we can always get the average. The average alone cannot be put together again.) The exact points are deleted after 15 days.

A chart of a year now reads 8,760 points, not 3 million.

**The alarm.** A program asks the same question every 30 seconds: "Were more than 5% of the requests errors, for 5 minutes?" Why "for 5 minutes"? One bad moment is normal, and nobody should be woken up for that.

Then three things are important:

- **100 servers have the same problem.** Send *one* message: "100 servers in Europe", not 100 calls.
- **No data is not good news.** If `web-17` sends nothing any more, there are no errors in the chart. It looks perfect. So "no points for 3 minutes" is an alarm, too.
- **Who watches the monitoring?** If it is broken, it cannot call anybody. So it sends a sign "I am alive" to another, very simple service every minute. If the sign does not come, *that* one calls.

And the monitoring must not depend on the things that it watches. Otherwise it breaks together with them.

### Say it in two minutes

> "There are 10 million series and a million points per second. I save the points of a series next to each other and only the changes. So a point needs 2 bytes, and 15 days are about 2.6 TB.
>
> The danger is the number of series. A label like 'customer' makes millions of them. So each team has a limit.
>
> After 15 days, I keep only one point per hour, with smallest, largest, sum and number.
>
> Alarms wait for some minutes, are put together into one message, and also fire when data is missing. A second, simple service watches the monitoring itself."
