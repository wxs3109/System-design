# Design a Distributed Key-Value Store

An online shop keeps the shopping cart of each customer under one key: `cart:mia` → `["shoes", "socks"]`. Other teams keep login sessions and settings in the same way. They never search inside the values. They only ask for a key.

Build a store for this, on many machines.

## The numbers

| | |
|---|---|
| All the data | 100 TB |
| One value | usually smaller than 10 KB |
| Requests at the busiest time | 500,000 reads and 500,000 writes per second |
| Speed | 99% within 10 ms |
| Where | One region with three zones (three separate buildings) |

## What it promises

- `GET(key)`, `PUT(key, value)` and `DELETE(key)`.
- After "saved", the value is still there when one machine breaks.
- The store goes on working when a whole zone is down. A cart that is a little old is better than an error page.
- A team can ask for stronger rules for its own data, and pays with a few more errors when something breaks.
- We can add machines while it is running.

Not part of the task: searching by value, and changing several keys together.

## How to use this case

First, take 30 minutes and [try it yourself](02-key-value-store-review-and-practice.md). Then read [the design](01-key-value-store-the-main-line-of-progressive-design.md) step by step.
