# Multi-tenancy and permission isolation

[Authentication](../../../../07-security-and-observability/01-authentication-and-authorization/README.md) verifies who is calling. Authorization checks whether that caller may perform this action on this resource in the selected tenant. A tenant ID in a request or trace is not proof of membership.

## Tenant boundaries

Shared infrastructure must not expose another tenant's assets, data, roles, usage, logs or query results. Include `tenant_id` in tenant-scoped database keys and filters, cache keys, storage paths, messages, jobs and usage records. A global principal can have memberships in multiple tenants.

Use restricted logs and traces for individual tenant investigations. Avoid unbounded [metric labels](../../../../07-security-and-observability/04-logs-metrics-and-tracing/01-signals-what-logs-metrics-and-traces-answer.md#2-metrics).

## Layers of permission

| Levels | Questions answered | Examples |
|---|---|---|
| Tenant | Does the enterprise allow a certain feature? | Whether to allow external sharing |
| Workspace | What can users do in a team space? | Admin, Contributor, Viewer |
| Item/Data | Can a user access an object or the data within it? | Read Report, run Pipeline, read a table |

Workspace permissions are suitable for default inheritance, and Item permissions are used for exceptional sharing. Tables, rows, or columns in the Data Store can also have more granular data permissions.

A global identity and its tenant memberships are separate:

```mermaid
flowchart LR
  P[Principal] -->|member_of| T[Tenant] -->|contains| W[Workspace]
  P -->|role_on| W
  W -->|contains| I[Item]
```

A principal may belong to two tenants. Require an explicit, verified tenant context rather than inferring one from a user ID.

## How to authorize a request

1. Authenticate the caller at the API gateway.
2. Resolve the principal and verify active membership in the selected tenant.
3. Look up the Workspace or Item in that tenant's authoritative catalog.
4. Reject a missing, inactive or mismatched resource.
5. Check tenant policy, Workspace role and Item permission for the requested action.
6. Recheck permissions at execution and enforce the applicable data policy on the read or write.

Permission to open a Report does not grant direct access to all its underlying tables.

## Three kinds of isolation

| Boundary | Guarantee | Example control |
|---|---|---|
| Principal | A user without an effective grant cannot read an Item even within their tenant. | Check roles and permissions for the actual Item. |
| Tenant | One customer cannot read another's data. | Require composite keys such as `(tenant_id, item_id)` and tenant filters on search results. |
| Capacity | One team's jobs cannot consume all resources. | Reserve shares and enforce concurrency limits. |

## Logical versus physical isolation

| Deployment | Mechanism | When to choose it |
|---|---|---|
| Shared infrastructure | Tenant-scoped rows, paths and cache keys | Default for cost efficiency |
| Separate shards | Dedicated metadata shards or queue partitions | Hot tenants or performance commitments |
| Dedicated cell or compute pool | Independent control or compute resources | Strict isolation or very large tenants |

Keep the external API and authorization checks consistent across all three deployments.

## Permission caching and revocation

Cache decisions by tenant, principal, resource, action and policy version. Increment the version on policy changes and publish invalidations. A cached version can itself be stale. Bound the combined delay across policy caches, grants and data access to meet the [revocation objective](01-scenarios-and-requirements.md#service-objectives-and-failure-boundaries). Deny sensitive actions if current policy cannot be verified.

## Test isolation and fairness

- Verify that data access requires tenant context and that a mismatched ID cannot return another tenant's records, even from search or cache.
- Scope worker grants to the Operation, tenant and required input and output resources.
- Limit API request rate by tenant, compute units by Capacity, and concurrency by Workspace and Item.
- Bound memory, scanned bytes and runtime for large queries. Keep interactive work separate from batch queues.
- Move unusually busy tenants to dedicated shards or pools when measured interference persists.
