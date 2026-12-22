# Case Design

This catalog trains transferable System Design thinking through specific cases, rather than copying mature products or writing complete product specifications.

The value of a case lies in whether the learner can independently derive the architecture from requirements, scale, and failures, explain what key mechanisms protect, and clarify the costs, boundaries, and stopping points of the current design.

The general granularity principle is:

> Enter the core learning path only if it changes architectural choices, correctness invariants, dominant capacity bottlenecks, fault semantics, or external contracts.

The rest goes into Optional, Reference or Parking Lot.

## Before your first case

You do not need all of Stage 07 first. Follow one request through the [API Gateway](01-common-basic-system/02-api-gateway/03-request-processing-and-security-policy.md) and distinguish three questions:

- **Who is calling, and may they do this?** [Authentication](../07-security-and-observability/01-authentication-and-authorization/01-identities-sessions-and-tokens.md) verifies a session or token. [Authorization](../07-security-and-observability/01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md) checks the action against the actual resource and tenant. A valid login alone does not grant access to a report.
- **Where did the time go?** A span times one step. [Trace Context](../07-security-and-observability/04-logs-metrics-and-tracing/03-distributed-tracing-and-context-propagation.md) carries a trace ID and the calling span's ID across service calls or queue messages so you can connect the steps. It is not proof of identity. Correlate logs by trace ID, never by logging credentials.
- **Are users getting the promised result?** Reuse the [Stage 02 reliability definitions](../02-core-concepts/01-availability-reliability-and-scalability/README.md): measure the fraction of valid requests that succeed within the latency limit (SLI), then set a target and window (SLO). [Alert](../07-security-and-observability/06-alerting-and-incident-response/01-alerting-on-symptoms-and-alert-fatigue.md) when user impact calls for action.

## 1. Goals and non-goals

Each case should train the following abilities:

- Clarify core scenarios, actors, system boundaries and Out of scope.
- Translate scale, latency, availability and consistency requirements into architectural constraints.
- Start with a minimal system and let the components gradually emerge from real stress.
- Reasoning for correctness using invariants, state transitions, and failure windows.
- Make magnitude estimates sufficient to influence design choices.
- Explain alternatives, trade-offs, escalation signals and stopping conditions.
- Re-derive the design after leaving the document and migrate to adjacent problems.

Not pursued by default:

- Exhaust the functions, configuration items and abnormal branches of mature products.
- Determine the complete API, Schema, Key, error code or deployment parameters in advance.
- Replace system-level reasoning with code implementation.
- Iteratively designed complete RBAC, auditing, billing, console and runbooks for each case.
- Mechanically add caches, queues, multiple regions or complex control planes without real needs.
- Incorporate all possible future questions into the first study.

## 2. Case classification and knowledge boundaries

| Classification | Judgment Question | Main Caller | Example |
|---|---|---|---|
| [General Basic System](01-common-basic-system/) | Does it serve many different businesses independently? | Other service or platform teams | Load Balancer, Cache, Object Storage, Scheduler |
| [Specific application system](02-specific-application-system/) | Is a user or business closed loop completed? | End User or Business Participant | News Feed, Search, Booking, Payment |
| [Platform System](03-platform-system/) | Does it uniformly carry multiple types of workloads and resources? | Platform users, developers and Workload | Serverless, multi-tenant data platform |

Classified according to the main responsibilities of the system, not according to whether a certain component can be reused.

- The infrastructure-components section explains the usage contracts, common implementations, and selection of ready-made components.
- The general-design-patterns section illustrates recurring call and data paths across systems.
- The case-design section forms an end-to-end reasoning loop around a design object.

### Choose a case by reading path

Start with a **full** case: it has a worked mainline and practice, or a multi-part walkthrough. A **partial** case develops parts of the design but lacks the full path. A **skeleton** is an outline of questions, not a worked solution. Use partial cases and skeletons as optional prompts rather than prerequisites.

| Category | Reading path | Cases |
|---|---|---|
| Basic | Full | [Load Balancer](01-common-basic-system/01-load-balancer/), [Distributed Cache](01-common-basic-system/03-distributed-cache/), [Rate Limiter](01-common-basic-system/04-rate-limiter/), [Object Storage](01-common-basic-system/05-object-storage/), [Job Scheduler](01-common-basic-system/06-job-scheduler/) |
| Basic | Full | [Notification System](01-common-basic-system/07-notification-system/), [Search Autocomplete](01-common-basic-system/08-search-autocomplete/), [Web Crawler](01-common-basic-system/09-web-crawler/), [Metrics Monitoring](01-common-basic-system/10-metrics-monitoring/), [Key-Value Store](01-common-basic-system/12-key-value-store/) |
| Basic | Partial | [API Gateway](01-common-basic-system/02-api-gateway/), [Message Queue / Event Stream](01-common-basic-system/11-message-queue-event-stream/) |
| Application | Full | [URL Shortener](02-specific-application-system/01-url-shortener/), [Pastebin](02-specific-application-system/02-pastebin/), [News Feed](02-specific-application-system/03-news-feed/), [Chat](02-specific-application-system/04-chat-system/) |
| Application | Full | [File Sync](02-specific-application-system/07-file-sync/), [Ticket Booking](02-specific-application-system/08-ticket-booking/), [Proximity Service](02-specific-application-system/16-proximity-service/), [Leaderboard](02-specific-application-system/17-leaderboard/) |
| Application | Partial | [Video Streaming](02-specific-application-system/05-video-streaming/) |
| Application | Skeleton | [Maps & Navigation](02-specific-application-system/06-maps-navigation/), [Payment Processing](02-specific-application-system/09-payment-processing/), [Ride Dispatch](02-specific-application-system/10-ride-dispatch/), [Search & Autocomplete](02-specific-application-system/11-search-and-autocomplete/) |
| Application | Skeleton | [Collaborative Editor](02-specific-application-system/12-collaborative-editor/), [Ads / Clickstream Analytics](02-specific-application-system/13-ads-clickstream-analytics/), [E-commerce Orders](02-specific-application-system/14-ecommerce-order-system/), [Recommendations](02-specific-application-system/15-recommendation-system/) |
| Platform | Full | [Multi-tenant Data Platform](03-platform-system/01-multi-tenant-data-platform/) |
| Platform | Skeleton | [Declarative Resource Control](03-platform-system/02-declarative-control-platform/), [Serverless / Developer Platform](03-platform-system/03-serverless-developer-platform/) |

For example, to practice prefix suggestions, use the full **Basic** case, not the broader **Application** search outline.

## 3. Pressure-driven progressive mainline

The default is to start with a minimum viable system without first showing the final architecture including all production components:

```text
Clarify the scene and boundaries
→ Get through the minimum normal process
→ Exposed correctness issues
→ Dealing with dominant scale bottlenecks
→ Inject critical faults
→ Verify guarantees and costs
→ Summarize and stop
```

Each evolution uses the same structure:

> Pressure or failure → Why the current solution fails → Minimum new mechanism → Guarantees obtained → Costs and new boundaries

Follow the following principles when deducing:

1. No new components will be added unless requirements, bottlenecks or faults are clear.
2. Prioritize one dominant problem during an evolution.
3. First fix the calling contract and correctness, and then optimize performance.
4. Capacity figures are used to eliminate untenable solutions and are not used to create false accuracy.
5. Failure analysis must describe user-visible results, retry boundaries, and recovery methods.
6. The final architecture must be re-derivable from the minimal system.

## 4. Three-layer learning granularity

| Level | Function | Typical content |
|---|---|---|
| Core Layer | Establishing Transferable Design Models | Boundaries, Contracts, Invariants, Progressive Architecture, Dominant Capacity, Critical Failures and Trade-off |
| Optional | Digging into 2–3 case-specific challenges | Alternative mechanisms and failure windows that would change the guarantees or architecture |
| Reference / Parking Lot | Reserve future entrance | Implementation details, product capabilities, multi-region, complete governance and reopening conditions |

A detail must meet at least one of the following before entering the core layer:

- Removing it would make the core requirement untenable.
- It protects an invariant that must be declared.
- It determines the major capacity, latency or cost bottlenecks.
- It changes the results seen by the caller on failure.
- It is a semantic contract that the caller must understand.

Full fields, algorithm code, product feature matrices, and general production governance generally do not belong to the core layer. Security and observability will still need to address minimum contracts, but will not expand into independent platforms unless they are the dominant issues in the current case.

### What to read inside a case

- **Core:** start with `README.md` for scope and assumptions, then read the numbered design mainline. For multi-part cases, follow the reading order in the case README.
- **Practice:** close the design and try `02-*-review-and-practice.md` where present. This is a learner exercise, not the editorial review.
- **Optional:** `optional/` and `optional-*.md` explore individual trade-offs. Skip them on the first pass.
- **Reference only:** `REVIEW.md` and `*-audit-report.md` document editorial decisions; `PARKING-LOT.md` records deferred questions and when to revisit them. None is a required lesson.

## 5. Minimum acceptance of core layer

The following content must be able to locate the answer in the case, but is not required to be arranged in fixed chapters:

1. **Learning Contract**: core scenarios, scale assumptions, goals, non-goals and completion conditions.
2. **External contracts and invariants**: What do success, failure, and timeout mean respectively; which results cannot occur.
3. **Progressive Architecture**: How does the normal path work, and what pressures are introduced by each component.
4. **Capacity Conclusion**: Use a few formulas to find out the dominant bottlenecks, hot spots and expansion directions.
5. **Critical Faults**: Select 2–3 categories of faults that best expose the semantics of this system, describing visible consequences, retries, degradation, and recovery.
6. **Trade-off and Validation**: What is selected, what is rejected, and what metrics or failure tests are used to prove the commitment.
7. **Boundary and Evolution**: In what scope does the current design hold, and what real signal triggers the next stage.

The general basic system must also clarify what it will not assume for the caller; specific applications must clearly depend on the basic system contract; the platform system must also explain tenant isolation, control plane/data plane and resource governance boundaries.

## 6. Completion and Stop

Case completion is determined by evidence of competency, not the number of pages of documentation. When not looking at documentation, learners should be able to:

- Draw the core architecture and explain the stress sources of the components in five minutes.
- Trace one normal process and at least two critical failure processes.
- Name 3–5 core invariants or system commitments.
- Complete a magnitude estimate and identify dominant bottlenecks.
- Explain at least three Trade-offs and one rejected offer.
- Explain Out of scope, precision bounds and upgrade signals.
- Determine which conclusions are reused in adjacent variants and which must be changed.

Once these conditions are met, the case is closed by default. The following situations are stop signals:

- New content only adds fields, enumerations, configuration options, or product features.
- Arguing about the exact number of nodes, timeouts, or shards when there is no basis for measurement.
- Each subsystem continues to recursively expand the control plane, operation and maintenance plane, and multiple regions.
- The new chapter does not change the architecture, invariants, capacities, fault semantics, or calling contracts.
- Core summaries are constantly postponed to the next version, the next Phase, or the next Step.

If the problem is not resolved, enter the Parking Lot and write down the actual reopening conditions. This general outline is also followed when AI-assisted learning: Prioritize questions and reviews, focus on a few high-value gaps in each round, and do not actively expand cases into product specifications.
