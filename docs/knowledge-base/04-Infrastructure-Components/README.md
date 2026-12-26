# Infrastructure Components

You do not build everything yourself. Load balancers, caches and queues exist already, and you can use them like a bought tool. This stage is about using them well: what each one does for you, what it does not do, and what happens when it fails.

Follow one order in a shop, and you meet most of them:

| Step | Component |
|---|---|
| The browser looks for the address of the shop | [DNS](01-dns-and-global-traffic-entry/README.md) |
| The pictures come from a place near the customer | [CDN](05-cdn-and-edge-delivery/README.md) |
| One of ten servers gets the request | [Load balancer](02-load-balancers-and-reverse-proxies/README.md) |
| Is this caller signed in, and not too fast? | [API gateway](03-api-gateway/README.md) |
| The product page is read again and again | [Cache](04-distributed-cache/README.md) |
| The email is sent later | [Task queue](06-task-queues-and-pub-sub/README.md) |
| Search and statistics both want to know about the order | [Event stream](07-event-streaming-platforms/README.md) |
| Pay, pack, send, wait for days | [Workflow platform](08-workflow-and-long-running-task-platforms/README.md) |
| Services find each other and read their settings | [Discovery and configuration](09-service-discovery-configuration-and-coordination/README.md) |
| The order service calls the payment service | [Calls between services](10-service-to-service-communication-infrastructure/README.md) |

Begin with [do you need it at all?](00-component-selection/README.md) Every component solves one problem and brings a new thing that can break.

To learn how such a component works inside, see the [infrastructure cases](../06-case-design/01-common-basic-system/README.md).
