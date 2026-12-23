# Design a serverless developer platform

**Status: Skeleton only (optional).** Sketch a deployment and rollback. This is a design prompt, not a worked solution.

## What does deployment success mean?

A developer submits source code or a built artifact. The platform must build, deploy, isolate, scale and route requests to a revision. Does success mean the artifact exists, the revision is ready, or real traffic has passed the rollout checks?

Assume bursty builds, many infrequently used applications, continuous logs and a mix of functions and containers. Balance cold-start latency against idle capacity. Keep each tenant's code, secrets, resource consumption and billing records isolated.

## Core object model

Define these objects, their identities and the versions that an invocation must be able to trace:

- `Project` and `Application`: tenant, permissions, environments, quotas and billing boundary.
- `Build`: source reference, builder, dependencies, status, provenance and logs.
- `Artifact`: immutable digest, signature, software bill of materials, scan results and retention policy.
- `Deployment`: target environment, artifact, configuration and secret references, release strategy.
- `Revision`: immutable runtime specification and identity. Track health and capacity separately as changing observations.
- `Route`: domain, path, traffic split, revision, retries, timeout and TLS policy.
- `Invocation`: request ID, deadline, revision, outcome, usage and metering records.

## From source to a running revision

### Build plane

- How do source and prebuilt artifacts enter the platform? Define queue fairness, caching, concurrency and cancellation.
- How do you isolate untrusted builds, restrict network and secret access and produce verifiable provenance?
- Can you distinguish a retry from a new build? If two builds differ, how will you locate dependency or environment drift?

### Deployment control plane

- When are the artifact, configuration, secret references and runtime version pinned?
- How do rolling, canary and blue-green deployments change traffic allocation? What triggers promotion or rollback?
- How do you keep traffic off unready instances while route changes propagate?

### Runtime and data plane

- Choose a process, container or microVM boundary. When can a sandbox be reused and when must it be destroyed?
- Define deadlines, concurrency, queuing, cancellation, retry and streaming semantics.
- Break a cold start into placement, sandbox creation, artifact loading, runtime initialization and user initialization.
- Compare scaling to zero with warm pools and minimum instance counts. Who pays for idle capacity?

## Traffic, overload and rollback

- Version route updates. Define the scope of atomic visibility, propagation delays and behavior for sticky sessions and long-lived connections.
- A healthy process can still return wrong results. Which error, latency, saturation and business metrics guard the rollout?
- Can the data plane keep serving the last known good configuration during a control plane outage? Which changes must stop?
- Order bounded queuing, load shedding, explicit errors, fallback and regional failover. Which requests are safe to retry?
- Restore compatible artifacts, configuration, valid secret references and routing together. What if an old credential has been revoked or a schema has changed?

## Multi-tenancy and security

- Distinguish build, deployment and runtime identities. When are secrets injected and how are they rotated?
- Limit CPU, memory, duration, concurrency, build minutes, storage, log volume and network egress.
- Define isolation for untrusted code, dependencies, sensitive logs, private networks and outbound requests.
- Assign ownership for domains, certificates, data residency, retention and deletion propagation.

## Observability and metering

Correlate tenant, build, deployment, revision, route version and invocation IDs in restricted logs or traces. Measure build delay, deployment progress, readiness, cold starts, request latency and errors, throttling, scaling decisions, resource usage, dropped logs and metering lag.

Where is billable usage committed? Define deduplication, late-event handling, price versions and reconciliation. A lost runtime log does not prove that an invocation never happened.

## Failure tests

- Crash during revision creation or a route change. Can the deployment resume from durable state?
- Fail startup or degrade live metrics. Verify that the previous revision can serve traffic and specify who can roll back.
- Send a burst to an application scaled to zero. Define queue limits, a cold-start objective, a rejection policy and a cost ceiling.
- Overload one tenant's build, logging or invocation path. Check the impact on other tenants.
- Rotate a secret, renew a certificate or delete a project. What evidence proves propagation and cleanup?
- Back up the logging or metering pipeline. How do serving, debugging and billing degrade and recover independently?

## Compare adjacent designs

The [resource control prompt](../02-declarative-control-platform/README.md) exposes a resource and controller contract. The [multi-tenant data platform](../01-multi-tenant-data-platform/README.md) centers on data assets and compute budgets. Which details should a developer deploying a revision never need to see?
