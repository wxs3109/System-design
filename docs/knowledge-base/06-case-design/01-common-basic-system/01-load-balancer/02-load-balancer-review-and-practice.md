# Load Balancer: review and practice

Read the [design walkthrough](01-load-balancer-progressive-design-mainline.md), then close it and answer from memory.

**Answer checklist:** name the pressure, explain why the design fails, propose the smallest change, state its guarantee and identify its cost or limit.

## 1. Define the contract

Allow five minutes:

1. Use one sentence to describe the responsibilities of the Load Balancer in this case.
2. What do `NO_ROUTE`, `NO_ELIGIBLE_ENDPOINT`, `OVERLOADED` and `TIMEOUT / RESET` stand for respectively?
3. Why does Backend Response not equal business success?
4. Why can’t the write request Timeout be interpreted as “not executed”?
5. Why choose L7 for this case? What needs will switch to L4?

Passing criteria: LB is only responsible for request-level Route, endpoint selection and proxying; by default, there is only one Backend Attempt per request, and the proxy results are not promoted to business facts.

## 2. Rebuild the minimal single-node design

Limited to 7 minutes:

1. Draw `Client → L7 Reverse Proxy → Backend Pool`.
2. Track TLS termination, Route matching, Endpoint selection, Backend connection reuse and response return.
3. When does round robin balance load as well as request counts?
4. In what three types of changes will the static Endpoint List fail?
5. What latency, capacity, and availability costs does a single proxy add?

Passing criteria: being able to derive a single proxy from a "stable entry point" instead of drawing a complete control plane, global entrance and algorithm set at the beginning.

## 3. Derive the design under pressure

Copy these prompts into your notes. For each one, explain what breaks, the smallest mechanism that fixes it, the guarantee it provides and its cost. Finish the whole exercise before comparing answers.

- [ ] Deployments add or remove endpoints.
- [ ] An endpoint stops responding.
- [ ] A recovering endpoint gets a full share immediately.
- [ ] Requests differ in cost.
- [ ] One proxy saturates.
- [ ] Routes and membership change together.
- [ ] The whole backend slows down.

[Compare your answers with the design review](REVIEW.md#pressure-and-response).

## 4. Capacity estimation

Assume: $Q=1{,}000{,}000$ Request/s, $CPS=100{,}000/s$, concurrent connections $C=2{,}000{,}000$, average response $B=10\,\text{KB}$.

1. Use $BW_{response}\approx QB$ to estimate the logical response bandwidth in the client direction. Why do Full Proxy's Backend inbound, Client outbound, request body, TLS, and cross-AZ traffic still need to be calculated separately by link?
2. If the rough calculation of each connection status and Buffer is $32\,\text{KB}$, use $M_{conn}\approx C\times32\,\text{KB}$ to estimate the memory level. Why doesn't this give the number of nodes directly?
3. Explain which resources are most likely to be exhausted first by Request/s, CPS, concurrent connections, and Bit/s.
4. Given the single-node safety upper limit obtained from the load test, write the four-axis node lower bound formula.
5. Why do we need to reserve a margin for AZ failures, rolling releases, and traffic surges?
6. Write the constraint that "after losing the maximum AZ, the remaining safe capacity still covers the peak demand".
7. What real measurements determine node count and Autoscaling Signal? Why can't separate load testing of the four capacity axes replace the combined load test?

Passing criteria: Only the response payload is about $10\,\text{GB/s}$, and the connection status is roughly calculated at about $64\,\text{GB}$; it can interpret the maximum value of the four axes, and then conduct fault margin verification, instead of just planning according to the average QPS.

## 5. Membership, health and deployment

1. What questions do Membership, Readiness, Active Health Check and Passive Ejection answer respectively?
2. Why can’t Health prove that the next business request will be successful?
3. What are the consequences of the detection threshold being too sensitive and too conservative?
4. Why does local passive Ejection not need to be synchronized to a strongly consistent global state?
5. Why might it be worse to continue removing instances when the entire Pool is slow?
6. How do Draining, Application Grace Period and Deadline cooperate when planning to release?
7. When the LB node or Endpoint suddenly crashes, which existing requests cannot be "drained"?

Passing criteria: Send new requests only to endpoints in the current snapshot that are locally healthy and accepting traffic. Explain detection delays, false ejections, differences between local views and why draining cannot prevent all interruptions.

## 6. Scheduling and long-lived connections

1. Why does Round Robin become unbalanced when the request cost difference is large?
2. What do the static Weight and dynamic load signals express respectively?
3. Why can randomly sampling a small number of candidates and then selecting the better ones avoid full scanning? What doesn't it guarantee?
4. Why might Least Connections be misleading under HTTP/2 / gRPC Multiplexing?
5. Why can’t Local In-flight / Latency View provide global precise optimization?
6. What can Sticky / Hash Routing solve? Why can’t it save the unique Session state?

Passing criteria: The algorithm is selected from the load model; it does not confuse the number of connections, the number of requests and the business cost, nor does it turn affinity into correctness dependence.

## 7. Fleet, configuration and control plane failures

1. Why don’t data plane nodes share per-request status? Which state remains local?
2. After a single Data Plane or single AZ fails, what is the difference between new connections and existing connections?
3. Why should Route, Pool and Endpoint be published as complete Snapshots instead of modified field by field?
4. What does atomic installation guarantee? Why doesn't it equal Fleet global simultaneous switching?
5. What error and latency signals should be observed for canary and rollback?
6. What can LKG keep after the Control Plane loses contact? What happens to new members, emergency removals, and Route updates?

Passing criteria: The control plane does not enter the per-request path; only self-consistent versions are installed on each data plane, while version skew and stale configuration windows are recognized.

## 8. Overload, Deadline and Retry

Given an arrival rate of $\lambda=1{,}000{,}000/s$:

1. Use $L=\lambda W$ to calculate the in-flight when the mean latency increases from $20\,\text{ms}$ to $200\,\text{ms}$.
2. Why does unbounded queue worsen memory, deadline and tail latency at the same time?
3. What do in-flight caps, short queues, and load shedding each protect?
4. If 20% of requests require an additional retry, use $Q_{attempt}=Q_{request}(1+A_{retry})$ to calculate Backend Attempt/s.
5. What conditions must be met for automatic retry? Why is it still unsafe to just add an idempotent key to the header that is not recognized by downstream?
6. Why should there be only one Retry Policy Owner for a call?
7. Why probe a recovered backend and ramp its traffic up gradually?

Passing criteria: In-flight increases from approximately $20{,}000$ to $200{,}000$; 20% one retry brings Attempt Rate to $1{,}200{,}000/s$. Ability to choose explicit deny to protect recovery instead of treating Queue and Retry as free reliability.

## 9. Scope and self-assessment

Determine whether the following changes should be entered into Optional, [Parking Lot](PARKING-LOT.md), or a separate case, and indicate which contract it changes:

1. Requires proxy bidirectional gRPC Stream and hours WebSocket.
2. Requires TCP Passthrough and end-to-end TLS.
3. It is necessary to select routes based on delay and compliance among the three Regions.
4. Authentication, Quota, API Version, Request Transformation and Developer Key are required.
5. The user login status only exists in a certain Backend process, and Sticky is required to never change.
6. DSR/eBPF must be used to achieve measured per-packet throughput targets.
7. Emergency security revocation requires that all Data Planes take effect simultaneously within one second.

### Ten-minute oral walkthrough

Explain the design from memory:

1. 2 min: Contracts, a minimal proxy, and outcome semantics.
2. 2 minutes: Membership, Health, Draining and Scheduling.
3. 2 min: Quad Capacity and Cross-AZ Fleet.
4. 2 minutes: Snapshot, LKG and control plane failure.
5. 2 minutes: Overload, retries, three trade-offs, and stopping points.

Check that you can:

- Derive components from pressure rather than memorize algorithms or product topology.
- Estimate detection, draining and configuration propagation delays.
- Estimate request rate, connection rate, concurrent connections and bandwidth.
- Distinguish between Request and Attempt, and limit overload and retry amplification.
- Leave Global Entry, L4 Fast Path, API Governance and the full product out of scope.

If you can explain the design from memory, revisit it only when requirements or measured bottlenecks change.
