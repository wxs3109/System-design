# Design a distributed cache

A shop reads product data 1,000,000 times per second. The database can do 50,000. So most answers must come from a **cache**: a store in memory that keeps copies. One machine is too small for it. Build a cache of many machines.

You know from [stage 4](../../../04-Infrastructure-Components/04-distributed-cache/README.md) how to use a cache. This case is about what happens when there are *many* machines, and one of them breaks.

## The numbers

| | |
|---|---|
| Reads | 1,000,000 per second |
| Data worth keeping | 500 GB |
| One machine | 50 GB of data, 150,000 reads per second |
| The database behind it | 50,000 reads per second |

## What it promises

- `GET`, `SET` with an end time, and `DELETE`.
- An answer within 1 ms.
- It may forget things. The database has the truth.
- When a machine of the cache breaks, the *database* must survive.

Take 20 minutes and [try it yourself](02-distributed-cache-review-and-practice.md). Then read [the design](01-distributed-cache-progressive-design-mainline.md).
