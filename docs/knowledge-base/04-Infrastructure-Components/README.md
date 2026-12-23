# Infrastructure Components

This chapter treats each infrastructure component as a black box and answers: **Where does it sit in the system? What external contract does it provide? What are its key configurations and limits? What does the caller observe when it fails? What responsibilities remain with the application?**

## How component contracts shape a design

A [queue](06-task-queues-and-pub-sub/README.md) can redeliver work after a worker crashes. [Idempotency](../02-core-concepts/06-idempotency-retry-and-deduplication/README.md) explains how to avoid duplicate effects. [Reliable event publishing](../05-general-design-patterns/03-reliable-event-publishing-path/README.md) combines a database, outbox, broker and consumer. The [news feed case](../06-case-design/02-specific-application-system/03-news-feed/README.md) shows what that means for a user waiting for a post to appear.

To design the infrastructure itself rather than select a component, explore the [infrastructure cases](../06-case-design/01-common-basic-system/README.md). For database, search, object and analytical storage choices, compare [storage types](../03-data-and-storage/03-storage-type-and-selection/README.md).

## Contents and Learning Order

| Order | Topic | Question it addresses |
|---|---|---|
| 00 | [Component Selection](00-component-selection/README.md) | How to determine from the immediate problem whether a component is worth introducing |
| 01 | [DNS and Global Traffic Entry](01-dns-and-global-traffic-entry/README.md) | How domain names are resolved and how global traffic selects an entry point |
| 02 | [Load Balancers and Reverse Proxies](02-load-balancers-and-reverse-proxies/README.md) | How requests within a region are distributed among healthy instances |
| 03 | [API Gateway](03-api-gateway/README.md) | How common API access policies are enforced centrally |
| 04 | [Distributed Cache](04-distributed-cache/README.md) | How hot data is read repeatedly with lower latency |
| 05 | [CDN and Edge Delivery](05-cdn-and-edge-delivery/README.md) | How static content and large objects are delivered near users worldwide |
| 06 | [Task Queues and Pub/Sub](06-task-queues-and-pub-sub/README.md) | How work queues and event broadcast decouple producers from consumers |
| 07 | [Event Streaming Platforms](07-event-streaming-platforms/README.md) | How events are retained, consumed, and replayed by partition |
| 08 | [Workflow and Long-Running Task Platforms](08-workflow-and-long-running-task-platforms/README.md) | How execution state survives across steps, timers, and process restarts |
| 09 | [Service Discovery, Configuration, and Coordination](09-service-discovery-configuration-and-coordination/README.md) | How endpoints, dynamic configuration, and small amounts of control state are managed |
| 10 | [Service-to-Service Communication Infrastructure](10-service-to-service-communication-infrastructure/README.md) | How HTTP/gRPC, connection pools, proxies, and meshes are used |

Start with [component selection](00-component-selection/README.md). Trace an incoming request through name resolution, load balancing and API policy enforcement. For background processing, compare competing workers, replayable streams and durable workflows.

## Choosing between similar components

| Requirement | Closest component | Important limitation |
|---|---|---|
| Distribute tasks among competing workers | Task queue | One worker per delivery attempt, not exactly-once execution |
| Let multiple independent consumers read and replay events | Event streaming platform | Not a regular work queue |
| Support multiple steps, long waits, timers, and status queries | Workflow platform | Not a single message delivery |
| Distribute network connections or HTTP requests within a region | Load balancer | Does not provide complete API governance |
| Enforce authentication, quotas, routing, and protocol policies at the entry point | API gateway | Should not host domain business logic |
| Cache and deliver static content worldwide | CDN | Does not replace authorization for business objects |

These are only starting points for producing candidates. The contract of the specific product, SKU, region, and configuration must ultimately be verified.

## Evaluating a candidate

After analyzing a component, record:

1. the current immediate problem and the conditions under which the component should not yet be introduced;
2. the component's position in the request, data, or control path;
3. its inputs, outputs, success semantics, and scope of guarantees;
4. key configurations, capacity, quotas, and cost;
5. its behavior during unavailability, overload, staleness, and recovery;
6. the boundaries among product capabilities, configured guarantees, and application responsibilities.

## Questions You Should Be Able to Answer

- Why is this component needed instead of calling the downstream system directly?
- Which guarantee does the design depend on, and what is its scope?
- Which configurations change ordering, latency, durability, or data safety?
- What does the caller observe when the component is down, slow, stale, or backlogged?
- Does the current load truly require it?
- What does the product solve, and what must the application still supply?
