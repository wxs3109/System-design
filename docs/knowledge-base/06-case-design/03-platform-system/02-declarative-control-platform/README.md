# Design a declarative resource control platform

**Status: Skeleton only (optional).** Sketch a control loop. This is a design prompt, not a worked solution.

## What does acceptance mean?

A user requests three replicas. The API persists the desired state before any replica is ready. Before the first controller finishes, the user requests five replicas. What should the API return, and when can the user trust a readiness signal?

Assume many small resources, bursty updates and many subscribers watching changes. Focus on resource identity, placement, isolation and convergence, not the internals of the container runtime.

## Core resources and status contract

Define these objects and identify the authoritative writer for each field:

- `Resource`: immutable identity, metadata, `spec`, `status`, `generation` and `resourceVersion`. Distinguish a change in desired state from a change to the stored record.
- `Spec`: the desired state. Which fields may users and higher-level controllers change?
- `Status`: observations, conditions, reasons and the generation the controller observed. Can a client distinguish a stale success from current readiness?
- `Operation` and `Event`: audit and debugging records, not the source of desired state.
- `Node`, `Capacity` and `Placement`: health, constraints, leases and allocation decisions.

When spec, status and running instances disagree, explain what each proves. Distinguish accepted, converging, ready and blocked states. State the assumptions under which convergence is possible.

## Design the control loop

1. **Admission:** Order authentication, authorization, defaulting, mutation, validation and policy checks. What happens if an extension times out?
2. **Resource store:** Define idempotent creation, conditional writes, deletion, pagination and read consistency.
3. **Watch:** Start from a consistent snapshot. Resume incremental changes after a disconnect or rebuild the view when history has expired.
4. **Reconciliation:** Use a work queue, deduplication and bounded backoff. Explain why reconciling current state works even if a notification is repeated or missed.
5. **Placement:** Account for capacity, affinity, exclusions, priority, fairness and preemption. At what point is a binding durable?
6. **Execution:** Deliver the target to a node, renew its lease and report observations. How are old agents fenced off?
7. **Deletion:** Coordinate a deletion timestamp, finalizers, dependent resources and garbage collection. How can an operator recover an abandoned finalizer?

## Failure tests

- Time out before and after a store write. A retry must neither create a duplicate identity nor overwrite a newer version.
- Pause a controller, advance the spec and commit a newer result. **Stale results must not overwrite results from the newer generation.** Test both status updates and external effects.
- Interrupt a watch and compact its history. Verify that a slow subscriber can rebuild a complete view.
- Fail between binding and node execution. Two instances must not hold the same exclusive resource at once.
- Inject a conflicting mutation or unavailable extension. Define the failure policy and limit the blast radius.
- Lose a finalizer's controller. How will operators identify, audit and repair any external resources left behind?
- Overload one tenant or cell. Which quotas, priorities and backpressure controls preserve recovery capacity?

## Extensions and upgrades

- Add a resource type through schema discovery, conversion, controller and permission contracts. What is the minimum authority its controller needs?
- Define defaulting, field ownership, unknown fields, deprecation and compatibility between adjacent API versions.
- Roll out controllers, admission extensions and agents independently. Test version skew, canary deployment, draining and rollback with old objects.
- Bound object counts, watch bandwidth, reconciliation rates, placement requests and extension CPU and memory by tenant.

## Observability and security

Measure API latency and errors, store saturation, watch lag, queue depth, reconciliation time and failures, desired-versus-observed drift, time awaiting placement, lease expiry, admission latency and finalizer age. Audit who changed which spec version, who approved or rejected the change and which controller reported status.

## Compare adjacent designs

The [multi-tenant data platform](../01-multi-tenant-data-platform/README.md) centers on assets and compute budgets. The [serverless design prompt](../03-serverless-developer-platform/README.md) asks how to hide resource management behind deployment and traffic contracts. Which parts of this control loop could serve both?
