# Metrics: is something wrong?

The pizza service has 12 services on 60 machines. Each one could give you 500 numbers. Which ones do you look at first?

## Three numbers for each service

Look at a service from outside, as a guest looks at a restaurant:

| | Question | For the order service at 19:20 |
|---|---|---|
| **Rate** | How many requests are coming? | 40 per second, as every Friday |
| **Errors** | How many of them fail? | 8%, normally 0.1% |
| **Duration** | How long do they take? | 9 seconds, normally 0.2 |

These three together are called **RED**. With them, you see quickly *that* something is wrong and *at which service* it begins. If the rate had fallen to 0, the problem would be in front of the service.

For machines, disks and connections, you ask other questions: how **busy** is it, is there a **queue**, and are there **errors**? For example: 100 of 100 database connections are in use, and 340 requests are waiting for one. A queue is the clearest sign that something is too small.

And do not forget the number that the boss would ask for: **orders per minute**. It is sometimes the only one that shows a problem. If the button "Order" has disappeared from the page, no service has any error. All numbers are green, and nobody can order.

## Metrics

How is such a number made? There are three kinds:

- A **counter** only goes up: "orders since the start: 81,204". Read it every 10 seconds, take the difference and divide it by 10. This gives the orders per second.
- A **gauge** goes up and down: "connections in use: 100".
- A **histogram** counts in boxes: how many requests took less than 0.1 s, less than 0.5 s, less than 1 s, and so on.

Why a histogram for the duration, and not simply the average? Of 100 orders, 95 take 0.2 seconds, and 5 take 20 seconds. The average is 1.19 seconds. This does not describe *anybody*: nobody waited for 1.19 seconds. Better: "95 of 100 are done within 0.5 seconds, and the slowest take more than 10". You know this from [tail latency](../../02-core-concepts/02-latency-throughput-and-tail-latency/README.md).

There is a second reason. With 6 machines, you want the number for all of them. Boxes can be **added**: 300 + 280 + … requests under 0.5 seconds. But you cannot calculate "the slowest 5% of all" from "the slowest 5% of each machine".

Labels make it possible to look closer: errors *for each city*, *for each service*. But never use a label such as the customer or the order number. Each new value makes a new line, and [soon there are millions](../../06-case-design/01-common-basic-system/10-metrics-monitoring/01-metrics-monitoring-progressive-design-mainline.md#the-label-that-breaks-everything).
