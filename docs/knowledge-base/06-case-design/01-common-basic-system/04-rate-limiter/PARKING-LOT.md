# Rate Limiter: Parking Lot

The following topics are not required for completion of this case. Reopen only when real demand or measurement bottlenecks arise.

## 1. Multiple Regions and Global Quota

Conditions for reopening: Multiple Regions must share the same business budget.

At that time, the accuracy contract needs to be determined first:

- Is strict intra-region and eventual cross-region consistency sufficient?
- During a network partition, should we prioritize availability or prevent quota overshoot?
- How much quota overshoot and what false-rejection rate are acceptable?
- Should global financial quotas be switched to a reconciled Quota Ledger?

When there is no business error budget, the globally strongly consistent Counter is not designed by default.

## 2. Token Lease and local budget

Reopening conditions: Shared Store or strict Hot Key has been measured as the dominant throughput bottleneck, and the business allows bounded quota overshoot.

At that time, the error upper bound is calculated based on the number of instances, Lease size, and In-flight requests, and the local budget is deduced from `maxOvershoot`. Token Lease is not a transparent performance optimization, it trades precision for throughput.

## 3. Complex multi-rule transactions

Reopening conditions: The business cannot accept the final Deny when other independent rules have already consumed the quota.

May require:

- Compile related Counters into the same consistency domain;
- Reservation / Commit / Cancel;
- Two-stage coordination;
- Explicit compensation semantics.

When learning for the first time, you only need to know the difference between independent accounting and all-or-nothing.

## 4. Managed rate-limiting service

Reopening conditions: The goal changes from learning cases to real multi-tenant products.

Then redesign:

- Policy CRUD, Validate, Simulate, Publish, Canary and Approval.
- Multi-tenant Quota, Temporary Waivers, RBAC, Auditing and Console.
- Complete Decision Explain, Usage queries and high-cardinality governance.
- Reservation, Outcome Report, Complex Action and Product SLA.
- Multi-Region disaster recovery, migration and compatibility protocols.

## 5. Reopening rules

Name a new requirement, failure or measured bottleneck. Explain where the current design fails and which guarantee or capacity limit changes. Define a test that would show the extension is sufficient.
