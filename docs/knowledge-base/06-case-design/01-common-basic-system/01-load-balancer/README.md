# Design a load balancer

A reverse proxy can route requests with round robin. What changes when a backend slows down, the endpoint list changes, or a whole zone goes offline?

Start with the assumptions here. Follow the [design walkthrough](01-load-balancer-progressive-design-mainline.md), then try the [closed-book exercises](02-load-balancer-review-and-practice.md).

Optional: [Health status and configuration convergence](optional/optional-health-status-and-configuration-convergence.md) and [Protocols, long-lived connections and affinity](optional/optional-protocol-long-connection-and-affinity.md). See the [Parking Lot](PARKING-LOT.md) for when to extend the design.

## Interview guide

| Answer section | Where to look |
|---|---|
| Requirements | [Learning contract](#1-learning-contract) |
| Estimation | [Fleet capacity across zones](01-load-balancer-progressive-design-mainline.md#5-sizing-a-proxy-fleet-across-zones) |
| API and Data Model | [Request and failure semantics](#3-minimum-external-contract); [Core model](#4-core-model) |
| High-Level Architecture | [Proxy fleet and control plane](#5-target-architecture-map) |
| Deep Dive | [Health and draining](01-load-balancer-progressive-design-mainline.md#3-endpoint-membership-health-and-draining) |
| Trade-offs and Extensions | [Overload and retries](01-load-balancer-progressive-design-mainline.md#7-backend-slows-down-overload-cannot-be-solved-by-queuing-and-retrying); [When to stop](01-load-balancer-progressive-design-mainline.md#9-verify-and-stop) |

## 1. Learning Contract

| Project | Agreement in this case |
|---|---|
| Core scenario | Within a Region, forward HTTP/Unary gRPC requests to healthy instances of the same Service through stable entry points |
| Design Objects | L7 Load Balancer that terminates TLS, understands HTTP semantics, and selects backend on a per-request basis |
| Core Guarantee | When there is a matching Route, at least one Eligible Endpoint and the load is within the safe capacity, the Backend Attempt is only created once by default |
| Scale assumptions | Peak $1{,}000{,}000$ Request/s, $100{,}000$ new connections/s, $2{,}000{,}000$ concurrent client connections, average response about $10\,\text{KB}$ |
| SLO boundary | Under normal load, the P99 latency added by the load balancer is less than $5\,\text{ms}$; the monthly unavailability target caused by LB itself is less than $0.01\%$ |
| Failure and Convergence | A single Data Plane instance or single AZ failure does not cause the entire ingress to disappear; health and configuration change goals converge on the order of 10 seconds, but zero-failure switchover is not promised |
| Digging deeper | Membership and Health; Data Plane expansion; Configuration convergence; Overload and retry amplification |
| Out of scope | Global Region selection, L4 kernel forwarding implementation, WAF/API governance, lossless connection migration, complete managed LB product |

These numbers are only used to expose the four different capacity axes of request, connection, handshake, and bandwidth; the final number of nodes must come from stress testing under the target protocol and payload distribution.

## 2. Scope

Core functions:

- Provides a stable Regional Listener that terminates client TLS and proxies HTTP requests.
- Map requests to a Backend Pool based on immutable Route Snapshot.
- Select targets from endpoints that are configuration enabled, locally healthy, and not draining.
- Supports Endpoint joining, fault removal, recovery Slow Start and Connection Draining with deadline.
- Scale out a data plane with no shared request state and preserve failure margin across AZs.
- Verification, versioning, canary release and configuration rollback; use Last Known Good Snapshot when the control plane fails.
- Prevent backend slowdowns from turning into cascading failures with bounded in-flight requests, queues, and retry budgets.

Out of scope:

- Global Region Selection and Cross-Region Failover for DNS/Anycast.
- Authentication, business authorization, quotas, request transformation, and API Lifecycle; these belong to API Gateway.
- WAF, DDoS cleaning, Bot Detection and business risk control.
- Backend's business status, transaction correctness and data persistence.
- TCP/UDP Fast Path, NAT/DSR, eBPF, Kernel Bypass and VIP Announcement Protocol.
- Migrate existing TCP, WebSocket or gRPC Stream across LB nodes.
- Complete certificate platform, tenant console, RBAC, billing, auditing and DR runbooks.

For the usage contract of ready-made components, see [Load Balancer and Reverse Proxy](../../../04-Infrastructure-Components/02-load-balancers-and-reverse-proxies/); this case only studies how the Load Balancer itself forms a scalable system.

## 3. Minimum external contract

The following table is a logical result and does not specify specific HTTP status codes:

| Results | What the caller can rely on | What not to assume |
|---|---|---|
| Backend Response | The response comes from the selected Backend Attempt | The business operation must be successful, or the Backend must be healthy |
| `NO_ROUTE` | The current Snapshot does not match Listener / Route | Retrying the same configuration will result in different results |
| `NO_ELIGIBLE_ENDPOINT` | This Data Plane currently has no safe endpoint to select | All Backend processes have died permanently |
| `OVERLOADED` | LB or Backend Pool has reached the declared safe concurrency/queue boundary | Queue longer or retry immediately to ensure success |
| `TIMEOUT / RESET` | No acknowledgable complete response | Backend No request received or no side effects produced |

By default, an entry request only generates one Backend Attempt. Limited additional attempts are allowed to be created by a unique policy layer only if a response has not yet been submitted to the caller, the failure type is safe to retry, the request itself is idempotent or the downstream does deduplicate according to the stable idempotent key, the deadline is still sufficient and the Retry Budget has margin. Merely carrying an idempotent key that is not recognized downstream does not make it safe to retry.

The load balancer guarantees endpoint selection and proxying, not the business outcome. A timeout can occur after the backend has processed a request. For a non-idempotent write, the outcome is unknown.

## 4. Core model

| Concept | Meaning |
|---|---|
| Listener / Route | Rules for determining Backend Pool based on connection and HTTP properties |
| Backend Pool | A set of candidate Endpoints for the same logical Service |
| Endpoint | Instance address and static Capacity Weight that can receive requests |
| Eligible Endpoint | An endpoint listed in the current snapshot, judged healthy by this data plane and accepting new requests |
| Backend Attempt | LB A proxy attempt initiated to an Endpoint |
| Config Snapshot | Full immutable versions of Routes, Pools, Endpoints and Policies |
| Data Plane | LB nodes that receive, select, and proxy requests online |
| Control Plane | Verify and publish Snapshot without entering the per-request path |

Membership is a statement that controls "who is allowed to be sent to"; Health is the Data Plane's time-sensitive judgment on "whether it is worth trying at this moment." If both are satisfied, the Endpoint can receive new requests.

## 5. Target architecture map

```mermaid
flowchart TB
    Client --> Entry["Regional Stable Entry"]
    Entry --> D1["Data Plane 1"]
    Entry --> DN["Data Plane N"]
    D1 --> B1["Backend 1"]
    D1 --> BM["Backend M"]
    DN --> B1
    DN --> BM

    Registry["Service Registry"] --> CP["Control Plane"]
    Operator["Route Owner"] --> CP
    CP -.versioned snapshot.-> D1
    CP -.versioned snapshot.-> DN
    D1 -.health probes.-> B1
    D1 -.health probes.-> BM
    DN -.health probes.-> B1
    DN -.health probes.-> BM
```

## 6. Core invariants

1. Send new requests only to endpoints in the current snapshot that this data plane considers healthy and that accept new traffic.
2. Config Snapshot fully verifies and installs atomically in a single Data Plane; Fleet can coexist with short-lived versions, but cannot install half of the configuration.
3. The Control Plane does not enter the request-by-request path; the Data Plane continues to use Last Known Good when the connection is lost, but it cannot pretend to have acquired new members or urgently revoke it.
4. Health Check is a delayed and possibly misjudged signal, which does not prove that the next business request will be successful.
5. Backend Response does not mean business success; Timeout / Reset does not mean Backend has not been executed.
6. By default, a request has only one Backend Attempt; any automatic retry is subject to semantics, deadline and Retry Budget.
7. Queues and in-flight must have upper bounds; explicitly reject when capacity is exhausted, and unbounded waiting cannot be used to hide overload.
8. Data Plane nodes do not share per-request status; if a node fails, Fleet can take over new traffic, but its existing connections and requests may still fail.
9. The scheduling algorithm pursues statistical load dispersion and does not promise precise proportions, fixed instances, or business state affinity.
10. The application can only trust the source identity header overwritten and written by the controlled LB, and cannot trust the client to forge values.

## 7. Completion standards

Check that you can do the following without notes:

- Derive the final architecture from a single proxy in five minutes and explain what pressures each mechanism is introduced by.
- Distinguish between Route Membership, Readiness, Active Health and Passive Ejection.
- Trace a normal request, a failed endpoint and a planned drain.
- Explain why Round Robin is imbalanced under heterogeneous requests, and the boundaries of local load awareness.
- Estimate request rate, connection rate, concurrent connections and bandwidth.
- Explain what Data Plane Fleet preserves, and why node failures can still lead to disconnections.
- Explain the role of versioned Snapshot, atomic install, canary and Last Known Good.
- Explain how backend slowdown induces queuing and retry amplification, and gives rejection bounds.
- Give at least three trade-offs and make it clear that Global Entry, L4 Fast Path, Sticky Status and Full Product Governance are not in scope.

For a worked failure analysis, see the [design review](REVIEW.md).
