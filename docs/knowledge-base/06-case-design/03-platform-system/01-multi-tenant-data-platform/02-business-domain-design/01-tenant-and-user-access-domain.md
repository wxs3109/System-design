# Tenant and user access domain

**Who is calling, which tenant is active and what can the caller do to this resource?**

The access domain maps external identities to global principals. An external identity provider handles login, MFA and password policy. The domain owns tenant state, membership, group and service identities, roles, permission policies, revocation and access auditing. It does not store Item content, allocate compute or hold source credentials.

## Authoritative records

```text
Principal(principal_id, principal_type, external_identity_id)
Tenant(tenant_id, name, state, policy_version)
TenantMembership(tenant_id, principal_id, tenant_role, state)
WorkspaceRole(tenant_id, workspace_id, principal_id, role)
ItemPermission(tenant_id, item_id, principal_id, action, effect)
```

The access domain owns memberships, roles and permissions. The asset domain decides whether a Workspace or Item exists.

## Internal capabilities

| Component | Responsibility |
|---|---|
| Tenant Service | Tenant Lifecycle and Organizational Policy |
| Principal Service | Stable mapping of external identities to internal Principals |
| Membership Service | Which Tenants the user or group belongs to |
| Authorization Service | Allow or deny a specific action |
| Policy Cache | Cache authorization results and expire by version |
| Audit Writer | Records sensitive management and authorization operations |

Deploy the first four components together initially. Keep identity, membership and policy records distinct.

## API examples

```http
POST /tenants/{tenantId}/members
DELETE /tenants/{tenantId}/members/{principalId}
PUT /workspaces/{workspaceId}/roles/{principalId}
POST /authorization:check
GET /principals/{principalId}/memberships
```

An authorization check request contains at least:

```json
{
  "tenantId": "contoso",
  "principalId": "user-7",
  "resourceType": "Item",
  "resourceId": "report-42",
  "action": "Run"
}
```

Bind this request to the authenticated principal. A principal ID and action alone do not identify the tenant or resource.

## Published and consumed events

**Publishes:**

- `TenantStateChanged`
- `MembershipChanged`
- `WorkspaceRoleChanged`
- `PermissionChanged`
- `PolicyVersionChanged`

**Consumes:**

- `WorkspaceCreated` and `WorkspaceDeleted`
- `ItemDeleted`

Remove obsolete grants asynchronously after final deletion. Authorization still checks current asset state so stale grants cannot open a deleted Item.

## How domains collaborate

| Domain | Responsibility |
|---|---|
| Asset | Supply the authoritative resource owner and lifecycle state. |
| Scheduling | Check `Item.Run` before accepting work and recheck at dispatch. |
| Connection | Verify data permissions before issuing a scoped grant. |
| Capacity | Require administrative permission to change budgets or assignments. |

If authorization is unavailable, fail closed for job execution, policy changes and credential issuance. Only independently public metadata may remain available without a fresh decision.

## When to split this service

- Extract authorization checks when their request rate greatly exceeds tenant management traffic.
- Deploy membership separately when directory synchronization and group expansion become bottlenecks.
- Separate audit storage when retention and access policies differ from ordinary operational records.
