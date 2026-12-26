# Design Metrics Monitoring

A company has 20,000 servers. Every 10 seconds, each of them reports numbers: how busy it is, how many errors it had, and so on. People look at charts, and somebody gets a call at night when something is wrong. Build this.

You know from [stage 7](../../../07-security-and-observability/README.md) which numbers are worth watching. This case is about storing them.

## The numbers

| | |
|---|---|
| Servers | 20,000 |
| Numbers from each one, every 10 seconds | 500 |
| So new points | 1 million per second |
| Keep | 15 days exactly, 1 year roughly |
| A chart of the last 6 hours | within 2 seconds |
| An alarm | within one minute after its rule is broken |

Losing a point now and then is fine. A missing alarm is not.

Take 20 minutes and [try it yourself](02-metrics-monitoring-review-and-practice.md). Then read [the design](01-metrics-monitoring-progressive-design-mainline.md).
