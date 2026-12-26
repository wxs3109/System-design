# Job Scheduler: design review

The short answer to the [practice](02-job-scheduler-review-and-practice.md).

| Question | Answer |
|---|---|
| Which tables? | `jobs` is the plan. `runs` has one row for each planned time |
| Who does what? | The scheduler finds due runs, a queue carries their numbers, workers do the work |
| 100,000 at the full hour? | 20 parts by job number, one scheduler each. Spread the jobs that can wait |
| Send first, or change the row first? | Send first. Then a run can come twice, but it is never lost |
| Two workers get the same run? | One update decides: from "waiting" or "queued" to "running" |
| A worker dies? | It had the run for two minutes only. Then another one gets it |
| The customer is called twice? | Possible. Each call has the run number |
| Important jobs? | Two queues with their own workers |

If you missed one, read its page in [the design](01-job-scheduler-progressive-design-mainline.md) again. Three days later, draw everything from memory.
