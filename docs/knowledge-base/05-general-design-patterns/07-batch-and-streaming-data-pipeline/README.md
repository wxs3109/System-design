# Batch and Streaming Data Pipelines

An order dashboard might promise that 99% of paid orders appear within five minutes. A daily settlement report may require every eligible payment before publication. The difference determines when the pipeline can declare its output ready, not just how quickly it reads events.

## Choosing a processing model

| Approach | Trigger and progress unit | Recovery | Cost | Typical latency |
|---|---|---|---|---|
| Batch | Schedule or complete file set | Rerun a partition or batch | Peak capacity and rescans | Hours to days |
| Micro-batch | Short interval of input positions | Replay a small range | Scheduling and small files | Seconds to minutes |
| Streaming | Continuous input, per-partition progress | Restore state and replay | Persistent workers and window state | Milliseconds to seconds, depending on the path |

Start with a scheduled batch if it finishes within the freshness budget. Move to incremental processing when full scans no longer fit or retries cost too much. A minute-long micro-batch may satisfy the dashboard without a continuously running stream processor. For one business action with a completion status, use a [task](../04-long-running-task-submission-and-execution/README.md) instead.

See [online and analytical workloads](../../03-data-and-storage/07-online-data-and-analytical-data/README.md) for workload isolation and [event streaming](../../04-Infrastructure-Components/07-event-streaming-platforms/README.md) for replay limits.

## Components and durable state

| Component | Responsibilities | Not responsible for |
|---|---|---|
| Source | Supply snapshots, files or committed changes | Publishing the report |
| Ingestion | Retain inputs and record their boundaries | Defining business metrics |
| Processor | Apply metric definitions, joins and transformations | Keeping the only progress record in memory |
| Checkpoint store | Persist recoverable input positions and state references | Serving business results |
| Sink | Store versioned output | Declaring a partial batch complete |
| Publisher | Expose a verified version | Repairing missing inputs |
| Reconciler | Compare source, progress and results | Replacing normal processing |

A dashboard is normally derived from authoritative payments. If the sink itself is an authoritative ledger, it needs a separate durable write and audit contract. Do not assume it can be discarded and rebuilt.

## Processing and publishing a complete version

1. Assign a run ID and pin the input range, code version, schema and metric definitions. For a payment total, specify whether refunds count and which date assigns a payment to a day.
2. Process the range into a staging area identified by run, window and output version. Record durable progress only for recoverable work.
3. Validate coverage, errors, key totals and business invariants. Account explicitly for filtered or quarantined records.
4. Atomically switch a manifest or catalog pointer to the verified output. Preserve enough metadata to trace that version back to its inputs.

| Milestone | What this guarantees |
|---|---|
| Ingestion accepted | The input is durably available under the retention contract. |
| Computation finished | The processor produced results, not necessarily durable ones. |
| Sink write committed | The specified output is durable, not necessarily complete. |
| Checkpoint advanced | Recovery will resume from the recorded boundary. |
| Version published | Readers can select the verified result. |

## Checkpoint ordering and replay

Suppose a worker processes offsets 100 through 109. The checkpoint stores the **next** offset to read.

- **Checkpoint 110 first:** a crash before the sink write makes recovery skip those ten inputs. The result is missing output.
- **Write output first:** a crash before checkpoint 110 causes replay. An unconditional increment can double the total.
- **Commit together if possible:** atomically persist the corresponding output, processing state and position. Otherwise make output durable and replay-safe before advancing progress.

Use a stable event ID for deduplication or replace a complete window by key and version. Recover staged but unpublished runs from durable metadata. A processor's exactly-once guarantee does not automatically cover an external database, email or payment API. See [idempotency and deduplication](../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md).

## Event time, late data and revisions

An order paid at 23:59 may arrive at 00:03. Decide whether the report groups by payment time or processing time, and state the time zone. A watermark estimates event-time progress; it does not prove that no earlier event will arrive.

Define allowed lateness and a policy for records arriving after closure: publish a correction, store them for review or exclude them under an explicit rule. Deduplicate repeated events and quarantine invalid timestamps. Financial close requires a business cutoff and reconciliation, not just a watermark.

## Backfill without corrupting live results

Backfill can load history, repair a transformation or incorporate late data. Use a separate run ID, frozen inputs and an isolated output version. Rate-limit by partition to protect ingestion, broker and sink capacity.

Compare coverage, sampled records and aggregates. Catch up with concurrent changes before switching readers, or use version checks so older calculations cannot overwrite newer results. If verification fails, keep the current version and resume from a durable boundary.

## Failure recovery and verification

| Failure | Recovery | Evidence |
|---|---|---|
| Source unavailable | Preserve the planned range and resume later | No files or offsets skipped |
| Processor crash | Restore state and replay from checkpoint | Replays leave totals unchanged |
| Partial sink write | Rewrite failed partitions or stage a new version | No partial output visible |
| Checkpoint store unavailable | Stop advancing progress; restore from durable state | Inputs match committed results |
| Incompatible schema | Isolate records, fix the reader and replay | Every rejected record accounted for |
| Growing backlog | Throttle backfill or add processing capacity | Oldest input age declines |
| Incorrect transformation | Restore a known-good version and recompute | Affected windows reconcile |

A successful restart is not proof of recovery. Reconcile the input range, checkpoint, durable results and published version. Compare source and sink counts according to the transformation: a daily total should not have one output row per payment.

## Capacity and interview questions

Estimate peak events and bytes per second, processing cost, window state, sink throughput, replay capacity and retention. Monitor end-to-end age, the hottest partition, errors, retries, quarantined inputs, checkpoint age and published version. Measure backfill's impact on live traffic.

1. Which freshness target rules out a simpler processing model?
2. What breaks if the worker crashes between the sink write and checkpoint?
3. How do late records, duplicates and corrections affect a closed window?
4. Which evidence establishes completeness before readers see the new version?
5. Can a replay finish before the source discards its oldest required input?
