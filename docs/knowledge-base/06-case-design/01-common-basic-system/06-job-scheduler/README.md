# Design a distributed task scheduler

A newspaper sends its morning mail every day at 06:00. A shop closes unpaid orders after 30 minutes. A bank makes reports on the first of the month. None of them wants to build the clock for this.

Build a service that starts other people's jobs at the right time.

## The numbers

| | |
|---|---|
| Jobs that run | 100 million per day |
| The worst moment | 100,000 become due in the same second, at a full hour |
| A job must start | within 5 seconds after its time, for 95% of the jobs |
| One run takes | a few seconds, sometimes up to an hour |

## What it promises

- A job that we accepted is not forgotten, even if a machine dies.
- The same run can happen twice when something breaks. The customers know this, and their programs can handle it.
- Important jobs do not wait behind unimportant ones.
- After several failed tries, a person can look at the job and start it again.

Not part of the task: jobs that wait for other jobs, and what the jobs do inside.

## How to use this case

First, take 30 minutes and [try it yourself](02-job-scheduler-review-and-practice.md). Then read [the design](01-job-scheduler-progressive-design-mainline.md) step by step. How one background job works is taught in [stage 5](../../../05-general-design-patterns/04-long-running-task-submission-and-execution/README.md).
