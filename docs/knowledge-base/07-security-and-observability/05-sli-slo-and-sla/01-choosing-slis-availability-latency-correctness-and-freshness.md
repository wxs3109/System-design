# What is "good"?

"The server was running all day." This is easy to measure, but Ana does not care. She wants to know where her parcel is. So look at it from her side.

## Good answers, divided by all requests

Choose one thing that Ana does: she opens the page of her parcel. When is this **good**? Write a sentence that a program can check:

> The page shows the parcel, without an error, within 1 second.

Then count:

```text
good ÷ all  =  2,997,000 ÷ 3,000,000  =  99.9%
```

It is always this fraction. So you can compare different things with each other, and everybody understands it.

Two details decide whether the number is honest:

- **What counts as "all"?** If somebody types in a parcel number that does not exist, and the page says "not found", this is a *good* answer. The page did its job. But a request that got no answer at all must be counted. It is easily forgotten, because the server has no line about it.
- **Slow is also bad.** An answer after 20 seconds has no error, but Ana left long ago. So put the time into the sentence.

And **where** do you measure? The order service itself says "all good". But perhaps the load balancer in front of it is broken. The closer you are to Ana, the more you see. The load balancer is a good place. In the browser, you see everything, but also Ana's bad Wi-Fi, which is not your fault.

## Quick, but from yesterday

Now something else goes wrong. The scanners in the parcel centers send "parcel 77 has arrived". A program reads these messages and changes the database. At 14:00, this program stops.

The page still works. It is quick and shows no error: 100% good! But at 18:00, it shows where the parcel was at 14:00. Ana is standing at the door and waiting.

So for data that comes from somewhere else, you need another sentence:

> A scan can be seen on the page within 2 minutes.

This is called **freshness**. Measure it for each scan: the time on the page minus the time of the scan. Again: good ÷ all.

But careful. If the program stands still, *no* scan gets onto the page, and so there is nothing to measure. So also count those that are still waiting: whichever has been waiting for more than 2 minutes is bad.

**How many of these sentences do you need?** Two or three for each important thing that people do. For the parcel page: "quick and without errors", and "fresh". With thirty, nobody looks at them any more.
