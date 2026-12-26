# Design a rate limiter

A company sells weather data through an API. Sunfarm, a customer, pays for **100 requests per second**. One night, a mistake in Sunfarm's program sends 5,000 per second. The other customers wait, and some get no answer at all.

Build the part that says "yes" or "too many" before a request reaches the weather service.

## The numbers

| | |
|---|---|
| Requests at the busiest time | 2,000,000 per second, for all customers |
| Servers at the entrance (gateways) | 50 |
| The check may add | less than 5 ms for 99% of the requests |
| Customers | 100,000, each with its own limit |

## What it promises

- A customer gets its limit, and can send a little more for a short moment.
- One customer cannot use up the service for the others.
- A "no" comes at once, and says when to try again.

Not part of the task: counting requests for the bill, recognizing attackers, and one limit for several regions together.

## How to use this case

First, take 20 minutes and [try it yourself](02-rate-limiter-review-and-practice.md). Then read [the design](01-rate-limiter-the-main-line-of-progressive-design.md) step by step.
