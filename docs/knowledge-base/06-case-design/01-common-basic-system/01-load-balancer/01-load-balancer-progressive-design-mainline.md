# Load Balancer: Progressive design

For each change, explain:

> Pressure or failure → Why the current solution fails → Minimum new mechanism → Guarantee obtained → Cost and boundary

Assume one region, L7 HTTP or unary gRPC and horizontally scalable stateless backends. Global routing, L4 forwarding and API policy enforcement are separate problems.

## 1. What a backend attempt proves

The load balancer selects an endpoint and proxies the request. Distinguish five outcomes:

- **Backend response:** the backend replied. Its API determines whether the operation succeeded.
- `NO_ROUTE`: no routing rule matched.
- `NO_ELIGIBLE_ENDPOINT`: no member currently qualifies for the route.
- `OVERLOADED`: the proxy rejected the request at its capacity limit.
- `TIMEOUT / RESET`: the backend may already have performed the operation.

By default, make at most one backend attempt per request.

**Invariant:** a proxy failure does not prove that the backend did nothing. Never retry a request transparently if doing so could repeat a side effect.

## 2. A single reverse proxy

### Pressure

The client needs a stable address, the Backend instance will scale horizontally, and each client is not expected to understand the instance list.

### Minimal mechanism

```mermaid
flowchart LR
    Client --> LB["L7 Reverse Proxy"]
    LB --> B1["Backend 1"]
    LB --> B2["Backend 2"]
```

A single proxy performs four steps:

1. Accept the connection and terminate TLS.
2. Use Host / Path and other attributes to match the Route.
3. Choose an endpoint from the static backend pool using round robin.
4. Establish or reuse a Backend connection and forward requests and responses.

L7 was chosen because this case requires routing by HTTP request, multiplexing connections, and differentiating response phases. If you only need TCP/UDP connection forwarding or end-to-end TLS, L4 may be more suitable, but is another implementation contract.

### Guarantees, costs and limitations

- The client only relies on one entry, and Backend can be added after the entry.
- Round robin distributes requests by count. It spreads load roughly evenly when instances have similar capacity and requests cost about the same. It does not guarantee equal load in every time window.
- LB adds a proxy jump, TLS/HTTP parsing cost and new failure points.
- The static list does not know about instance release, crash or overload; the next step is to solve "who is eligible to receive new requests".

## 3. Endpoint membership, health and draining

### Pressure

Instances are subject to scaling, rolling releases, and failures. The static list will continue to send requests to the exited instances, and may also allow new instances that are not Ready to immediately bear the full share.

### Minimal mechanism

An endpoint is eligible only when **all three** checks pass:

- The current membership snapshot lists it in the pool.
- This proxy considers it healthy.
- It is accepting new requests, not draining.

These mechanisms maintain that state:

- Membership: The control plane lists the endpoints in each pool.
- Active health checks: Probe readiness at bounded cost. Require consecutive successes or failures to avoid flapping.
- Passive ejection: Reduce an endpoint's weight or temporarily remove it after repeated connection errors, timeouts, protocol errors or failures attributable to that endpoint. Ordinary `4xx` responses and unclassified `5xx` responses are not enough: the request or a shared dependency may be at fault.
- Slow start: Gradually increase the weight of new or recovered endpoints.
- Draining: Stop sending new requests before a planned shutdown. Give existing requests and connections a deadline to finish.

Health judgments are stored locally in each Data Plane to avoid synchronizing each detection result into a global consensus on the request path. Membership is a configuration fact, and instantaneous Health is a local observation; the two cannot be mixed into a Boolean field.

### Failure window

Health checks run at intervals and use timeouts and thresholds, so a failed endpoint can still receive requests briefly. An overly sensitive threshold ejects healthy endpoints by mistake. A conservative one extends the failure window. Passive ejection can limit the impact of partial failures, but ejecting endpoints when all backends slow down further reduces capacity.

Draining is not a lossless migration either: each LB can only stop itself from creating new attempts to the Endpoint; old nodes in configuration propagation, direct traffic, and existing long connections may still exist. After the deadline, outstanding connections can be forcibly closed.

### Guarantees, costs and limitations

- Endpoints that have been confirmed to be unhealthy or draining will no longer receive new requests from this node.
- New instances will not take full traffic share directly from zero.
- Health only means "worth trying" and does not prove the success of the next business request.
- Detection traffic, local state and false ejections are new costs; for detailed status convergence, see [Health status and configuration convergence](./optional/optional-health-status-and-configuration-convergence.md).

## 4. From round robin to load-aware routing

### Pressure

Even if the number of requests is the same, the execution time, response size, and backend capabilities of different requests may vary significantly. Pure Round Robin will cause slow requests to gather accidentally, and the number of connections under long connections cannot represent the number of requests within the connection.

### Minimal mechanism

1. Static Weight expresses the known capability differences of instances, using weighted Round Robin as the baseline.
2. Data Plane gives priority to healthy Endpoints with lower local load based on the in-flight, recent delay and failure signals it sees.
3. To avoid full scanning every time, you can randomly sample a small number of candidates and then select the better ones.
4. New Endpoints and newly restored Endpoints are still subject to Slow Start.

Least Connections is suitable for "one connection is approximately one job" protocol; under HTTP/2 or gRPC Multiplexing, one connection carries many concurrent Streams, and the number of connections can be misleading. Core should measure In-flight Request/Stream and latency closer to real resources.

### Guarantees, costs and limitations

- Scheduling can adapt to heterogeneous instances and local slow nodes, reducing requests from piling up on busy nodes.
- Each Data Plane only sees the traffic sent by itself, and local optimality does not mean global exact uniformity.
- If the feedback is too fast, it will oscillate, and if it is too slow, it will not be able to catch up with the load; the signal selection needs to be smooth and upper bounded.
- Hash / Sticky are only introduced when the calling contract requires bounded affinity; hot keys will still create hot spots, and instance changes will be remapped.

## 5. Sizing a proxy fleet across zones

### Pressure

Check four independent capacity limits:

| Dimensions | Main consumption |
|---|---|
| Request/s | HTTP parsing, routing, logging and Backend Attempt |
| New connection/s | Accept, TLS Handshake, connection establishment and source port |
| Concurrent connections | Socket status, Buffer, File Descriptor and memory |
| Bit/s | NIC, Kernel Copy, proxy buffers and Cross-AZ Cost |

In this case, the peak value is $Q=1{,}000{,}000$ Request/s, the average response is about $B=10\,\text{KB}$, and the logical bandwidth of only responding to Payload is about:

$$
BW_{response}\approx Q\times B\approx10\,\text{GB/s}\approx80\,\text{Gb/s}
$$

If the peak concurrent connection is $C=2{,}000{,}000$, each connection is only calculated based on the state and Buffer of $32\,\text{KB}$:

$$
M_{conn}\approx C\times32\,\text{KB}\approx64\,\text{GB}
$$

A full proxy receives the response from the backend and sends it to the client. Count both legs, request bytes, TLS and protocol overhead when sizing interfaces and cross-zone links. Compare the resulting traffic with measured per-node limits before choosing a fleet size.

### Minimal mechanism

```mermaid
flowchart TB
    Client --> Entry["Regional Stable Entry"]
    Entry --> A["Data Plane / AZ-A"]
    Entry --> B["Data Plane / AZ-B"]
    Entry --> C["Data Plane / AZ-C"]
    A --> Pool["Backend Pool"]
    B --> Pool
    C --> Pool
```

- Multiple Data Plane nodes with no shared request status jointly undertake ingress traffic.
- Nodes are distributed across AZs; capacity planning reserves a Headroom after the fault domain fails.
- Backend connection pool, Health view, In-flight and Breaker state remain local.
- Scaling is triggered by the earliest saturated axis of request, connection, handshake, bandwidth and tail latency.

Assume that the four upper bounds of a single node under safe utilization obtained by the stress test are $q_{node}$, $cps_{node}$, $conn_{node}$, $bw_{node}$, and the node lower bound used only for preliminary planning is:

$$
N_{base}\ge\max\left(
\frac{Q}{q_{node}},
\frac{CPS}{cps_{node}},
\frac{C}{conn_{node}},
\frac{BW}{bw_{node}}
\right)
$$

Then check based on single AZ failure and release margin, instead of giving a fixed number of nodes based on average QPS. For each dominant dimension of Request/s, CPS, Connection and Bandwidth, the following should be met:

$$
Capacity_{fleet}-Capacity_{largest\ AZ}\ge Demand_{peak}
$$

If growth or node release is allowed during the failover, the corresponding margin should also be included on the right.

### Guarantees, costs and limitations

- The total capacity of the Data Plane can be scaled out, and a single node or single AZ failure will not cause the entire stable entry point to disappear.
- New connections after a node failure can fall to other nodes, but existing connections and in-flight requests to the node may still Reset/Timeout.
- Fleet has multiple local health and load views, so the selection will not be completely consistent globally.
- How the stable entry point sends the connection to Fleet through the cloud network, VIP or Anycast is platform dependent, and the underlying protocol is not designed in this case.

## 6. Atomic configuration snapshots

### Pressure

Route, Pool and Membership will change. If the Data Plane updates fields separately, there may be a temporary half-configuration in which the Route points to the new Pool but the Endpoint has not yet arrived; incorrect configuration may also destroy the entire entry at once.

### Minimal mechanism

1. Control Plane generates a complete Config Snapshot from Route Owner and Service Registry.
2. Verify reference integrity, conflicts, scale limits, and security constraints before publishing.
3. Each Data Plane downloads the full version and switches atomically after the local build is successful.
4. Roll out to a few canary nodes first, observe `NO_ROUTE`, `NO_ELIGIBLE_ENDPOINT`, 5xx and delay, and then expand the release.
5. When the new version is abnormal, re-publish the last known good content to a higher version; do not allow Data Plane to accept the version number regression.
6. When the Control Plane is unavailable, the Data Plane continues to use the LKG; at the same time, new Endpoints, emergency removals, and Route changes cannot be propagated normally.

Fleet does not need to switch versions at the same instant, but Version Skew must be quantified. Requests may hit different Data Planes to see the old and new Routes within the propagation window; if a change requires global atomic switching, a stronger contract is needed instead of pretending that Push arrives at the same time.

### Guarantees, costs and limitations

- A single node always uses a self-consistent complete Snapshot, and there is no semi-installed configuration.
- A control plane failure does not directly stop the running data plane.
- LKG improves availability but allows control state to become stale; propagation caps for emergency revocation must incorporate risk.
- Snapshot construction, canary, rollback and version observation increase the complexity of the control plane; this case does not expand the Registry consensus and complete configuration products.

## 7. Backend slows down: overload cannot be solved by queuing and retrying

### Pressure

According to Little's Law, in a stable system:

$$
L=\lambda W
$$

When the arrival rate $\lambda=1{,}000{,}000/s$ and the mean end-to-end latency increases from $20\,\text{ms}$ to $200\,\text{ms}$, the average In-flight will increase from about $20{,}000$ to $200{,}000$. If unbounded queuing continues, LB's memory, connection pool, and deadline will be exhausted first.

Transparent retry also amplifies the Backend Attempt Rate:

$$
Q_{attempt}=Q_{request}(1+A_{retry})
$$

If 20% of requests are retried one extra time, the number of Backend attempts increases from $1{,}000{,}000/s$ to $1{,}200{,}000/s$; this will delay recovery when the Backend is overloaded.

### Minimal mechanism

- Set In-flight / Connection caps and short bounded queues by Backend Pool.
- When the boundary is exceeded, clear `OVERLOADED` is returned, giving priority to preserving the completion probability of accepted requests.
- Use end-to-end deadlines; stop meaningless queuing and proxy work as soon as possible after upstream cancellation.
- Passive Ejection is used for a few abnormal instances; if the entire Pool is slow, perform Admission Control / Load Shedding instead of emptying all instances.
- No retry by default; only when a response has not been submitted to the caller, the failure type is safe to retry, the request itself is idempotent or the downstream does perform idempotent key deduplication, and the deadline is still sufficient, limited retry, backoff, and jitter will be performed by the unique policy layer, and are subject to the Retry Budget.
- After Backend recovery, use a small amount of detection and Slow Start to gradually reflow to avoid recovery storms.

### Guarantees, costs and limitations

- A slow Pool will not overwhelm the entire Data Plane with unbounded in-flights and queues.
- Explicit rejection reduces apparent success rates but protects critical traffic and resilience.
- LB cannot create capacity for Backend; the real business priority and degradation still belong to the caller/Gateway.
- Automatic retry must meet the following requirements: the response has not yet been submitted, failure can be safely retried, the request has end-to-end idempotent semantics, the deadline is sufficient, and the budget is sufficient; otherwise, the return result is unknown.

## 8. Final architecture and responsibilities

```mermaid
flowchart TB
    Client --> Entry["Regional Stable Entry"]
    Entry --> D1["Data Plane 1"]
    Entry --> DN["Data Plane N"]
    D1 --> Pool["Eligible Backend Pool"]
    DN --> Pool

    Registry["Service Registry"] --> CP["Control Plane"]
    Routes["Route Owner"] --> CP
    CP -.immutable snapshot.-> D1
    CP -.immutable snapshot.-> DN
    D1 -.local health.-> Pool
    DN -.local health.-> Pool
```

| Mechanism | What pressure is introduced | What is not responsible for |
|---|---|---|
| L7 Reverse Proxy | Stable entry and request-level routing | Business success and data persistence |
| Membership + Health | Instance changes and failures | Predicting that the next request will be successful |
| Draining + Slow Start | Release, exit and recovery | Lossless migration of existing long connections |
| Weight + Load-aware Choice | Heterogeneous instances and request costs | Globally accurate and uniform |
| Data Plane Fleet | Single node four-axis capacity and failure | Keep the existing connections of the failed node |
| Versioned Snapshot + LKG | Dynamic configuration and control plane failure | Full Fleet effective at the same time |
| Bounded In-flight + Shedding | Backend slowdown and queuing amplification | Increase business capacity for Backend |
| Retry Budget | Short and safely retryable failures | Eliminate unknown results or provide Exactly-once |

## 9. Verify and stop

Minimal validation only covers core promises:

- For both hard and partial failures of a single endpoint, verify the detection window, false-ejection rate and gradual recovery against the targets.
- During scaling and release, new Endpoints will not be overwhelmed instantly, Draining will no longer accept new requests and has a deadline.
- Load-aware selection is better than Round Robin when request cost is skewed; local algorithm does not oscillate.
- In the event of a single Data Plane/single AZ failure, the ingress retains new traffic capacity and it is clear what will happen to existing connections.
- Invalid or half-referenced configurations cannot be installed; Canary rollout, Rollback, LKG and Version Skew are observable.
- When the backend is slow, the connection pool is exhausted and traffic suddenly increases, the queue is bounded, rejection is clear, and Retry does not exceed the budget.
- Use real connection reuse and payload distribution to jointly impose QPS, CPS, concurrent connections, TLS and bandwidth pressure; running a single axis separately cannot prove the safety of the combined load.

Minimum indicators include ingress Request/s and Backend Attempt/s, P50/P99 latency breakdown, In-flight and errors per Pool / Endpoint, Active / New Connections, TLS Handshake Rate, inbound and outbound bandwidth, Ejection / Drain status, Snapshot Version distribution, Retry Amplification, Queue and Shed Rate. Average is not a substitute for Endpoint and AZ distributions.

Try the [review exercises](02-load-balancer-review-and-practice.md). Optional: [Health status and configuration convergence](optional/optional-health-status-and-configuration-convergence.md) and [Protocol, long-lived connections and affinity](optional/optional-protocol-long-connection-and-affinity.md). See the [Parking Lot](PARKING-LOT.md) for when to extend the design.
