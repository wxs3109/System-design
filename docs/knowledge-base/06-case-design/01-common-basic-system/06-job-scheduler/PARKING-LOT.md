# Job Scheduler: Parking Lot

Questions that an interviewer may ask at the end. A short answer is enough.

**"Can you promise that a job runs exactly once?"** No. We can call the customer, and the answer can get lost. Then we do not know if it happened. We can promise "at least once" and send the run number, and the customer can ignore the second call.

**"Why not simply use the delay of the queue?"** For some minutes, that is fine. But for "next month", many queues cannot wait so long. And if the customer cancels the job, it is hard to take a message out of a queue. A row in a table is easy to change.

**"What if job B may only start after job A?"** When A is done, look which jobs wait for it, and make their runs due. With many such rules, take a [workflow tool](../../../04-Infrastructure-Components/08-workflow-and-long-running-task-platforms/README.md). That is another product.

**"The table gets 100 million rows per day."** The scheduler looks only at runs that are due, with an index on status and time. Finished runs go to a cheaper place after 30 days.
