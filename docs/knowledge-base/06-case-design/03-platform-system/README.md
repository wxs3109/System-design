# Platform systems

A platform gives teams a shared way to manage resources and run workloads. What does it guarantee when one tenant overloads a shared resource?

## Differences from the other two types of cases

| System | Design question | Examples |
|---|---|---|
| Basic service | How can callers rely on one capability? | Cache, scheduler, object storage |
| Application | How does a user complete a task? | News feed, booking, video streaming |
| Platform | How can different workloads share a control plane and resource model? | Analytics, resource control, application hosting |

## Case map

| State | Case | Core objects | Design focus |
|---|---|---|---|
| ✅ | [Multi-tenant data platform](01-multi-tenant-data-platform/) | Tenant, Capacity, Workspace, Item, Workload | Isolation, compute budgets and data pipelines |
| 📋 | [Declarative resource control](02-declarative-control-platform/) | Resource, spec, status, controller, node | Reconciliation, admission, placement and extensions |
| 📋 | [Serverless developer platform](03-serverless-developer-platform/) | Project, build, artifact, revision, route, invocation | Rollout, rollback, cold starts, isolation and metering |

✅ Worked design. 📋 Optional design prompt, not a worked solution.

## Compare the platform contracts

| Platform | What users submit | What the platform promises | Feedback loop |
|---|---|---|---|
| Multi-tenant data | Assets, queries or jobs | Enforce permissions and compute budgets, then publish complete results | Track each run and reconcile its output |
| Declarative control | Desired resource state | Reconcile actual state with the current specification | Watch, reconcile and report status |
| Serverless | Code or an artifact and routing rules | Deploy, run and scale a revision | Observe live traffic and promote or roll back |

## Questions for a platform design

- Which identifiers survive a rename or a move? Who owns each resource, permission, run and usage record?
- Which tasks belong to the control plane, compute plane and data plane?
- How can a new workload register without changing every core service?
- How do you limit the blast radius of a busy tenant, a failed cell or a regional outage?
- How do you version contracts, roll out changes gradually and roll them back?
- What separate SLOs apply to metadata, interactive queries and background jobs?
- How can you show that one tenant cannot exhaust another's quota and that usage is traceable?

## Minimum contract for platform cases

For each call or event between domains, explain how the system recovers from a failure, duplicate, out-of-order delivery or version mismatch.

- Assign one authoritative writer to each resource. Other domains request changes through commands or events.
- Define event names, schemas, partition keys, idempotency keys and compatibility rules.
- Distinguish desired state, observed state, run status and business data. Explain how they converge.
- Define acceptance, execution, failure, cancellation, timeout and the commit point for success.
- Check the tenant, principal, cell and resource version or epoch at each relevant boundary.
- Avoid uncoordinated dual writes. Use a transactional outbox, conditional updates or a recoverable workflow with reconciliation.
- Test adjacent contract versions during a gradual rollout. Plan schema migration, connection draining and rollback for older clients.
