# Load Balancer: design review

## Pressure and response

| Pressure | Mechanism and limit |
|---|---|
| Deployments add or remove endpoints | Refresh membership and drain departing endpoints. Bound the drain time; a long stream may still break. |
| An endpoint stops responding | Combine readiness probes with local failure signals. Detection takes time and a shared outage can fool probes. |
| A recovering endpoint gets a full share immediately | Ramp its weight up gradually. Recovery takes longer but cold caches get time to warm. |
| Requests differ in cost | Start with weighted round robin, then compare local in-flight work. No proxy knows the global load. |
| One proxy saturates | Spread proxies across zones. Check request rate, connection rate, concurrent connections and bandwidth after losing the largest zone. |
| Routes and membership change together | Validate a complete snapshot and switch atomically per proxy. Different proxies may briefly run different versions. |
| The whole backend slows down | Bound queues and retries, propagate deadlines and shed load. A timeout after forwarding still leaves the business outcome unknown. |

## Test the guarantee

At one million requests/s, a rise from 20 to 200 ms in average residence time raises average in-flight work from 20,000 to 200,000. Check whether admission control caps the growth before memory runs out.

## Further practice

- [Case assumptions](README.md)
- [Design walkthrough](01-load-balancer-progressive-design-mainline.md)
- [Review and practice](02-load-balancer-review-and-practice.md)
- [health status and configuration convergence](optional/optional-health-status-and-configuration-convergence.md)
- [protocol, long connection and affinity](optional/optional-protocol-long-connection-and-affinity.md)
- [When to extend the design](PARKING-LOT.md)
