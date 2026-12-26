# Design a load balancer

A shop has 40 web servers. The customers know only one address. Something must stand in front, take each request, and give it to one of the 40. Build this **load balancer**.

You know from [stage 4](../../../04-Infrastructure-Components/02-load-balancers-and-reverse-proxies/README.md) how to *use* one. Here you build one. Only three ideas are really hard, and each has its own page.

## The numbers

| | |
|---|---|
| Requests | 40,000 per second |
| One web server can do | 1,500 per second |
| The load balancer may add | at most 1 ms |

## What it promises

- A broken server gets no new requests after a few seconds.
- A new version of the shop can be installed without errors for the customers.
- When one machine of the load balancer breaks, the shop goes on.

Take 20 minutes and [try it yourself](02-load-balancer-review-and-practice.md). Then read [the design](01-load-balancer-progressive-design-mainline.md).
