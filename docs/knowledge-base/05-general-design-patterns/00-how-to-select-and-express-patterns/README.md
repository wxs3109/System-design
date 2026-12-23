# Choosing and Explaining Design Patterns

A design pattern describes how components cooperate to solve a recurring problem. A [consumer group](../../04-Infrastructure-Components/07-event-streaming-platforms/README.md#consumer-groups-and-rebalancing) is a component feature. Committing an order and publishing a recoverable event to several consumers is a [design pattern](../03-reliable-event-publishing-path/README.md).

## Start with an invariant and a simpler alternative

An invariant is a condition that must remain true even when a step fails. For example, once the API accepts a report request, a worker crash must not erase the only record of the work. Before introducing a queue, ask whether one worker could claim pending rows directly from the database.

| Requirement | Try first | Signal to reconsider |
|---|---|---|
| Fast reads | Indexed query | Repeated reads saturate the database |
| Reliable completion | Synchronous call | Execution exceeds the request deadline |
| Safe migration | Pause writes and copy | Copy time exceeds permitted downtime |
| Limited failure impact | Single regional deployment | One fault affects too many tenants |

Use the signal to justify each new component. A second store, a broker or an orchestrator also adds state that someone must operate and recover.

## State ownership and reconstruction

The owner is the service allowed to interpret and change a fact. Persistence alone does not make a copy authoritative.

| State | Owner | Recovery source |
|---|---|---|
| Order | Order service | Authoritative database and recovery log |
| Publication intent | Order service | Outbox committed with the order |
| Delivery progress | Messaging system or consumer | Retained messages and checkpoints |
| Search document | Projector | Catalog snapshot and committed changes |

Ask who can correct an order, then who can rebuild a search document. A projector may rewrite a document without gaining authority to edit the catalog. A lost order usually cannot be reconstructed from search results.

## API success versus end-to-end completion

Suppose an API commits a report request and returns an operation ID. The caller knows the request is durable, not that a report exists. Completion requires a readable result with the correct tenant, inputs and version. Specify a time target, a status query and a recovery owner for the interval between those two promises.

Trace three paths for each pattern:

1. **Normal execution:** identify the input, stable ID, state changes, commit boundary and response. Follow any asynchronous work to its visible result.
2. **Failure:** interrupt the flow between commits. Consider a lost response, partial fan-out, duplicate delivery or an older result arriving late. What can the caller tell?
3. **Recovery:** name the component that retries, compensates, rebuilds or reconciles. Specify the checkpoint, idempotency rule, stopping condition and evidence of success.

## Detecting and repairing partial results

A failure window is the interval in which one action can commit without the next. A concrete example gives more information than a claim of eventual consistency.

| Failure window | Detection | Recovery and verification |
|---|---|---|
| Commit succeeds, relay stops | Old pending outbox rows | Republish; compare view versions with source versions |
| Worker commits, acknowledgment lost | Redelivery and retry counts | Reuse the result; verify a single business effect |
| Cache invalidation lost | Stale response samples | Refresh or bypass; measure time until old values disappear |
| Old writer resumes after cutover | Commits under a stale epoch | Fence it; reconcile both sides through the last commit |

For an uncertain external outcome, look it up by the original business key. Retrying without knowing whether the first attempt committed can create a second effect.

## Comparing benefits and costs

- **Correctness:** which states may diverge, for how long, and which may never be stale?
- **Latency:** what does the synchronous path cost? When do asynchronous results become visible?
- **Throughput:** does the design move work from reads to writes? Which key becomes hot?
- **Availability:** during failure, can the service return older data, offer a reduced result or safely fall back? When must it reject the request?
- **Recovery:** how much spare capacity and retained history does repair need?
- **Cost:** what extra storage, network traffic, compute and operational work does the design require?

For example, cache-aside reduces database reads but introduces stale data and fallback spikes. Fan-out on write speeds up reads but multiplies writes and may build a backlog.

## Building a one-page pattern card

| Field | What to explain |
|---|---|
| Problem | The measured limit of the simpler approach |
| Invariant | The business condition to protect |
| Authority | Which state wins a conflict |
| Flow | Request path and asynchronous work |
| API success | What has committed at response time |
| Failure windows | The most consequential interruptions |
| Recovery | How to repair partial work and prove completion |
| Trade-off | Benefits gained and costs accepted |
| Exit | When to simplify or replace the pattern |

Use [core concepts](../../02-core-concepts/README.md) for guarantees, [data and storage](../../03-data-and-storage/README.md) for ownership, and [infrastructure components](../../04-Infrastructure-Components/README.md) for product contracts. Practice applying the card to a [case](../../06-case-design/README.md).

## Interview checklist

- [ ] Can I explain why a simpler design fails before drawing the solution?
- [ ] Does every copy have an owner and a recovery plan?
- [ ] Can the caller distinguish acceptance from completion?
- [ ] Have I named a retry limit and a way to handle unknown outcomes?
- [ ] Is the freshness limit separate from the permission-revocation deadline?
- [ ] Can I demonstrate recovery rather than just describe a retry?

[Design pattern index](../README.md)
