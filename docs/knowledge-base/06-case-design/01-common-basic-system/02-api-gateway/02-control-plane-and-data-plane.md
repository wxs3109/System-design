# Control plane and data plane

The most important architectural split of API Gateway is to separate "configuration rules" and "processing requests".

## What do the two planes do?

| Part | Responsible content | Whether it is located in the user request path |
|---|---|---|
| Control plane | API registration, routing, certificates, authentication methods, rate limiting rules, canary rollouts | No |
| Data plane | Receives requests, executes local rules, selects backends, forwards and returns responses | Yes |

```mermaid
flowchart TB
    O["Operator / CI"] --> A["Admin API"]
    A --> V["Validate and Compile"]
    V --> C[("Versioned Config Store")]
    C --> P["Config Distributor"]
    P -. immutable snapshot .-> G1["Gateway AZ-1"]
    P -. immutable snapshot .-> G2["Gateway AZ-2"]
    P -. immutable snapshot .-> G3["Gateway AZ-3"]
    U["Client Traffic"] --> G1
    U --> G2
    U --> G3
```

Dotted lines represent configuration releases and solid lines represent online requests. Online requests should not make synchronous calls to the control plane in order to obtain routing rules.

## Core components of the control plane

- Admin API: Receive API, routing, certificate and policy changes.
- Validator: Checks for duplicate routes, invalid certificates, unknown services and dangerous timeouts.
- Compiler: Compiles high-level configuration into immutable snapshots that can be quickly read by the data plane.
- Versioned Config Store: Saves each configuration version and operator, supporting auditing and rollback.
- Distributor: Push the configuration to the Gateway instance or let the instance pull the configuration, and collect ACK.

## What is saved in the data plane?

Each Gateway instance saves locally:

- Current configuration snapshot and last stable version;
- Routing table, certificate and public key cache;
- Service discovery results and backend health status;
- Local rate-limit counters and short-lived cached results;
- Connection pooling, Circuit Breaker status and few runtime statistics.

The gateway does not own authoritative business data such as orders, users or payments. If an instance fails, other instances can take new requests.

## A secure configuration release

1. Verify the configuration and generate a new immutable version.
2. Publish to a small number of canary Gateway instances first.
3. Check configuration ACK, routing error rate, `4xx/5xx` and latency.
4. After the indicators become normal, gradually expand according to the availability zone.
5. If errors rise, publish the last stable snapshot under a newer version number.

Keep older versions immutable. A rollback republishes known stable content as a new version rather than editing the bad configuration in place.

## What to do when the control plane fails

When the control plane is temporarily unavailable:

- The data plane continues to use the last verified snapshot to process requests;
- It is forbidden to receive new configurations that cannot be persisted;
- Certificates and public keys must be actively refreshed and alerted before expiration;
- Service discovery can use the last known instance for a short period of time, but must respect instance health checks;
- After the control plane is restored, check the version on each instance and send the latest verified snapshot to lagging instances.

A control-plane outage delays changes. Continue serving only while the last validated snapshot and required credentials remain valid.
