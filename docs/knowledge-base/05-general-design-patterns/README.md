# General Design Patterns

You know the parts now: caches, queues, replicas, workflows. This stage puts them together. Each lesson takes one problem and follows **one request** from the first click to the end: what happens when all goes well, what is left when it stops halfway, and who repairs it.

Begin with [choosing and explaining a pattern](00-how-to-select-and-express-patterns/README.md). After that, the order is free.

| What hurts | Lesson |
|---|---|
| Many people read the same data | [Cache read path](01-cache-read-path/README.md) |
| The database cannot answer all the questions | [Read scaling and derived read models](02-read-scaling-and-derived-read-model/README.md) |
| Other programs must hear about a change | [Reliable event publishing](03-reliable-event-publishing-path/README.md) |
| The work takes minutes, or starts later | [Long-running tasks](04-long-running-task-submission-and-execution/README.md) |
| One post goes to many people | [Fan-out and aggregation](05-fan-out-and-aggregation/README.md) |
| Several companies must all say yes | [Sagas and business workflows](06-saga-and-business-workflow/README.md) |
| Millions of records become one report | [Batch and streaming pipelines](07-batch-and-streaming-data-pipeline/README.md) |
| One page needs answers from several services | [Resilient synchronous calls](08-resilient-synchronous-call-path/README.md) |
| One mistake stops all customers | [Cells and multi-region topologies](09-cell-and-multi-region-topology/README.md) |
| The database must be replaced while people use it | [Evolution and data migration](10-evolution-and-data-migration/README.md) |

Then use them in the [design cases](../06-case-design/README.md).
