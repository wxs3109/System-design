# Case Design

Practice deriving a design from requirements, load and failure modes. For each mechanism, explain what it protects, what it costs and when you would change it.

## Before your first case

You do not need all of Stage 07 first. Follow one request through the [API Gateway](01-common-basic-system/02-api-gateway/03-request-processing-and-security-policy.md) and distinguish three questions:

- **Who is calling, and may they do this?** [Authentication](../07-security-and-observability/01-authentication-and-authorization/01-identities-sessions-and-tokens.md) verifies a session or token. [Authorization](../07-security-and-observability/01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md) checks the action against the actual resource and tenant. A valid login alone does not grant access to a report.
- **Where did the time go?** A span times one step. [Trace Context](../07-security-and-observability/04-logs-metrics-and-tracing/03-distributed-tracing-and-context-propagation.md#3-context-propagation) carries a trace ID and the calling span's ID across service calls or queue messages so you can connect the steps. It is not proof of identity. Correlate logs by trace ID, never by logging credentials.
- **Are users getting the promised result?** Reuse the [Stage 02 reliability definitions](../02-core-concepts/01-availability-reliability-and-scalability/README.md#state-your-goals-clearly-with-sli-slo-and-sla): measure the fraction of valid requests that succeed within the latency limit (SLI), then set a target and window (SLO). [Alert](../07-security-and-observability/06-alerting-and-incident-response/01-alerting-on-symptoms-and-alert-fatigue.md#2-what-makes-an-alert-actionable) when user impact calls for action.

## Goals and non-goals

Identify the actors, the outcome they need and the boundaries of the system. Sketch the smallest design that works. Use a rough estimate or a concrete failure to explain why it needs to change. Then close the lesson and adapt the design to a related problem.

Skip exhaustive API fields, deployment settings and product features. Add a cache, queue or second region only when you can name the problem it solves.

## Which kind of system are you designing?

| Category | Main question | Primary caller | Examples |
|---|---|---|---|
| [Basic systems](01-common-basic-system/) | What reusable guarantee does the service provide? | Other services | Load balancer, cache, scheduler |
| [Application systems](02-specific-application-system/) | Can a user complete a specific task? | End users or business partners | News feed, booking, payment |
| [Platform systems](03-platform-system/) | How do different workloads share resources safely? | Developers, users and workloads | Serverless platform, multi-tenant data platform |

Classify the system by its main responsibility. [Infrastructure components](../04-Infrastructure-Components/README.md) explain the contracts of individual building blocks. [Design patterns](../05-general-design-patterns/README.md) show recurring interactions. Cases combine them into an end-to-end design.

## Choose a case by reading path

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

For example, to practice prefix suggestions, use the worked [Search Autocomplete case](01-common-basic-system/08-search-autocomplete/README.md), not the broader [optional search prompt](02-specific-application-system/11-search-and-autocomplete/README.md).

## Build the design one pressure at a time

1. Clarify the scenario, assumptions and boundaries.
2. Trace one successful request through the smallest viable system.
3. Identify an invariant the design could violate. Fix the contract before tuning performance.
4. Estimate the dominant bottleneck and introduce just enough capacity to remove it.
5. Inject a failure. Explain what the caller sees, whether a retry is safe and how the system recovers.
6. Check the guarantee and cost. Can you now reconstruct the design without looking?

For example, if a timeout makes a booking ambiguous, adding read replicas will not prevent duplicate bookings. First give the request a stable identity and define what a retry returns.

## What to read inside a case

| Reading path | What to do |
|---|---|
| Core | Read the topic overview for scope and assumptions, then follow the worked design in topic order. |
| Practice | Close the design and try the review questions or practice exercises, where available. |
| Optional | Return to a deeper trade-off when it changes a guarantee or failure outcome. |
| Reference | Revisit a deferred question when a real requirement makes it relevant. |

Keep a detail in the core design if removing it breaks a requirement, changes an invariant or caller-visible outcome, or hides the main capacity, cost or latency constraint. Every case needs basic security and observability contracts. Design those systems in depth only when they drive the architecture.

## What a complete design explains

- **Scope:** Who calls the system, at what scale, and what is out of scope?
- **Contract:** What do success, failure and timeout mean? What must never happen?
- **Architecture:** How does one request flow through the system? Why is each component necessary?
- **Capacity:** Which estimate rules out a simpler design? Where is the hot spot?
- **Failures:** For two or three important failures, what can users see, retry and recover?
- **Trade-offs:** Which alternative did you reject? What metric or failure test distinguishes the designs?
- **Evolution:** Which change in load or requirements would force a redesign?

For a basic service, explain what callers must handle themselves. For an application, identify the service guarantees it depends on. For a platform, also explain tenant isolation, resource governance and the control plane versus the data plane.

## Completion checklist

Without referring to the worked design, can you:

- Draw the core architecture in five minutes and explain why each component exists?
- Trace one successful request and at least two failure paths?
- State three to five invariants or user-visible guarantees?
- Make an order-of-magnitude estimate and identify the dominant bottleneck?
- Explain three trade-offs and one rejected design alternative?
- State the limits of the estimates and the signal that would change the design?
- Adapt the design to an adjacent problem and explain what changes?

Stop when you can do this. If further discussion only adds fields or guesses exact shard counts and timeouts, record the question and the measurement that would make it worth revisiting.
