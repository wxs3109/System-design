# Job Scheduler: design review

## Pressure and response

| Pressure | Mechanism and limit |
|---|---|
| Creation commits but the response is lost | Deduplicate by tenant and creation key. This protects job creation, not a downstream charge. |
| The database commits just before a publisher crash | Commit the enqueue transition and outbox row together. A relay can publish again after a lost acknowledgment. |
| Queue redelivery reaches several workers | Conditionally claim the queued execution. Only the winner creates an attempt and lease in that transaction. |
| A worker disappears after claiming | Expire the lease, recheck ownership and retry with bounded backoff. A paused worker can still resume. |
| The previous worker reports late | Reject a stale attempt or token. Deduplicate external effects separately by execution ID. |

## Test the guarantee

Pause a worker through lease expiry, let another attempt claim the execution, then resume the first. Its completion must update zero rows. Verify separately that the receiver accepts only one effect.

## Further practice

- [Case assumptions](README.md)
- [Design walkthrough](01-job-scheduler-progressive-design-mainline.md)
- [Review and practice](02-job-scheduler-review-and-practice.md)
- [Cron scheduling semantics](optional/optional-cron-scheduling-semantics.md)
- [Scheduler transaction boundaries](optional/optional-semantic-implementation-reference.md)
- [When to extend the design](PARKING-LOT.md)
