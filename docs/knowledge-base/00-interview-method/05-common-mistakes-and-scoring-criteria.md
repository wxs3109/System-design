# Common Mistakes and Scoring Criteria

A useful review asks more than whether the diagram looks right. Can you trace each decision to a requirement, explain where it breaks, and adjust it when the interviewer changes an assumption?

## What interviewers evaluate

Expectations vary by role. These six dimensions give you a consistent way to compare practice sessions.

| Dimension | Positive evidence | Warning sign |
| --- | --- | --- |
| Requirements and scope | Identify users, core flows, scale and exclusions | Start drawing before agreeing on the problem |
| Structured communication | Outline the plan, manage time and summarize decisions | Jump between details without finishing a path |
| Technical correctness | Trace an API call to stored data and back | The proposed keys cannot serve the API |
| Capacity and scalability | Use estimates to predict the first bottleneck | Assume adding instances fixes every limit |
| Reliability and consistency | Explain what callers see during failure and recovery | Promise success without defining what survives |
| Trade-offs and collaboration | Compare alternatives and respond to new constraints | Defend a preference without discussing its costs |

A missing component matters when its absence breaks a requirement. If the design works without it, explain why you left it out.

## Mistakes in framing and modeling

### Designing before clarifying scope

“Design a video platform” could mean transcoding, playback, recommendations or metadata search. Ask about the core actions, read/write ratio, latency and consistency targets. Then narrow the task:

> I’ll cover upload, processing and playback. I’ll define the interface to recommendations but leave the ranking model out of scope.

### Listing components instead of decisions

Start with the smallest architecture that supports the core flow. Before adding a cache, queue or partition, answer three questions:

1. Which requirement fails without it, and under what load?
2. How does the mechanism address that failure?
3. What operational cost or new failure mode does it introduce?

### Disconnecting the API from the data model

A time-ordered list needs a way to find one user's records in a stable order. A retried create needs a way to recognize the original operation. Trace one write and one read from caller to storage and back, including authorization, errors, asynchronous effects and retries.

### Estimating without making a decision

Use peak requests per second to check instance capacity, daily bytes and retention to estimate storage, and outbound bandwidth to evaluate a CDN. Compare the busiest key with a single partition's capacity before relying on an average. State the assumptions and units behind each comparison.

## Mistakes in failure analysis and trade-offs

### Covering only the happy path

Choose one operation and ask:

- After a timeout, can the caller safely retry, accept a degraded result or check status?
- If a consumer crashes after writing but before acknowledging delivery, what prevents duplicate effects?
- How does the system recover after losing the primary database or an availability zone?
- What are the [recovery objectives](../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md)? How much recent data can be lost (RPO), and how long can the service be down (RTO)?

### Treating terminology as a guarantee

“Eventual consistency” does not specify a freshness target. State the guarantee separately for each operation:

> We aim to update the public like count within a few seconds. The person who clicked Like must see their own action immediately, so the personal indicator reads the committed relationship rather than inferring it from the count.

### Promising every guarantee at once

[CAP](../02-core-concepts/03-cap-and-consistency-model/02-cap-partition-and-pacelc.md) asks what happens when replicas cannot communicate. A replica that cannot confirm the latest booking may have to reject a reservation rather than sell a seat twice. A feed can often serve an older ranking instead. State what can be stale, what must be correct, and what becomes unavailable.

### Choosing the wrong deep dive

Ten minutes on login leaves little time to explain why a popular author's post might overload feed delivery. Choose one or two constraints specific to the prompt. For object storage, consider durability or resumable uploads rather than a progress bar.

### Omitting the alternative

State the goal, compare choices, then explain the cost:

> To reduce feed read latency, I’ll precompute entries for ordinary authors. This increases storage and write amplification. For authors with millions of followers, I’ll merge recent posts at read time instead, at the cost of extra read latency.

### Running out of time before verification

Reserve the last three to five minutes to trace the main flows, check them against the original requirements and name the largest remaining uncertainty. Identify a metric or failure test that would resolve it.

## Mock interview scorecard

Score each dimension from 0 to 4. Record a timestamp and a concrete example for each score in your notes.

| Score | Evidence |
| --- | --- |
| 0 | Missing, or a critical error remains unresolved |
| 1 | Fragments of an answer only after prompting |
| 2 | Basic coverage with weak justification or frequent hints |
| 3 | Independent, coherent reasoning with clear trade-offs and limits |
| 4 | Identifies hidden constraints and tests the decision against them |

### Requirements and scope

Score: __/4

- Did I identify the users and their main actions?
- Did I distinguish features from quality targets?
- Did I state the scale, read/write ratio, service objectives and exclusions?

### Structured communication and time management

Score: __/4

- Did I outline a plan and leave enough time for a deep dive and summary?
- Did I summarize decisions and invite input before changing focus?
- Did I return to the main question after interruptions?

### Technical correctness

Score: __/4

- Did the APIs, data model and component responsibilities agree?
- Could I trace the critical read and write paths end to end?
- Did I identify single points of failure and protect key invariants?

### Capacity and scalability

Score: __/4

- Did I use estimates to justify specific choices?
- Did I check hotspots, partition limits, cache capacity and bandwidth?
- At ten times the traffic, which component would fail first and what would I change?

### Reliability, consistency and operations

Score: __/4

- Did I explain timeouts, safe retries, deduplication and backpressure?
- Did I choose consistency guarantees per operation?
- Did I describe replication, failover, recovery and graceful degradation?
- Which metrics, logs, traces and alerts would reveal user impact?

### Trade-offs and collaboration

Score: __/4

- Did I compare alternatives and explain their costs against requirements?
- Did I clarify assumptions and revisit them when challenged?
- Did I listen to prompts and correct mistakes?

## Interpreting the total

Add the six scores for a maximum of 24. These are practice targets, not predictions of hiring decisions.

| Total | Next practice goal |
| --- | --- |
| 0–9 | Rehearse a consistent sequence from scope to summary. |
| 10–14 | Fix the first missing step in a read, write or recovery path. |
| 15–19 | Defend a difficult trade-off with evidence. |
| 20–24 | Try an unfamiliar prompt or a mid-interview constraint change. |

Flag critical errors separately. A good total cannot compensate for lost acknowledged writes, duplicate charges, a broken core flow or a refusal to revisit a contradiction.

## Expectations by role

- **Intermediate:** clarify the main requirements, choose suitable components, trace a working design and address bottlenecks with guidance.
- **Senior:** identify hidden constraints and failure modes independently. Show selective depth by spending time on the highest-impact decision. Explain migration risk, cost and operations.
- **Staff and above:** define ownership across teams and a delivery sequence. Distinguish immediate needs from future scaling, regional, compliance and cost constraints.

## Review template

Use the [mock interview log](../08-templates-and-review/review-log.md) to record the prompt, time limit, actual time per phase, total score and critical errors. Then capture evidence:

- Best-supported decision and least-supported decision:
- Missed requirement or failure scenario:
- Interviewer prompt and response:
- First bottleneck at ten times the load:

Choose one behavior to stop, one to start and one to continue. Use the same rubric for the next few sessions so you can compare results.

## Final minute checklist

- Can I map each core feature to a working path?
- Do the estimates support the capacity plan?
- Did I explain the main consistency and reliability guarantees?
- Did I justify a consequential trade-off and identify the next bottleneck?
- Can I answer the original question in one sentence?
