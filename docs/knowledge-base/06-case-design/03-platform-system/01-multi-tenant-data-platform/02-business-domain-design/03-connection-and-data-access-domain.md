# Connection and data access domain

**How can a run access a data source without exposing long-lived secrets?**

A Connection describes a configured source. A credential grant authorizes a specific Operation for a limited time. The domain manages endpoints, connectivity checks, secret references, rotation, data policies and grant auditing. It does not transfer datasets, save Pipeline definitions or administer Workspace roles.

## Authoritative records

```text
Connection(tenant_id, connection_id, source_type, endpoint, auth_method)
CredentialReference(tenant_id, connection_id, secret_reference, version, state)
DataAccessPolicy(tenant_id, resource_id, principal_or_workload, allowed_actions)
CredentialGrant(tenant_id, operation_id, attempt_id, scope, expires_at, state)
```

Connection metadata records endpoints and authentication methods. Keep long-lived keys in the secret store, never in logs, events or definitions.

## Internal capabilities

| Component | Responsibility |
|---|---|
| Connection Service | Connection CRUD and connection testing |
| Secret Broker | Save, rotate, and reference long-term Secrets |
| Credential Broker | Issue scoped, short-lived execution credentials |
| Data Authorization | Check the data scope of each Operation |
| Access Audit | Record who accessed what for which Operation |

In the first version, these capabilities can be deployed together, but the Secret Store must maintain independent security boundaries.

## API examples

```http
POST /workspaces/{workspaceId}/connections
POST /connections/{connectionId}:test
POST /connections/{connectionId}:rotateCredential
POST /execution-credentials:issue
POST /execution-credentials:revoke
```

The worker presents its execution credential alongside this request:

```json
{
  "operationId": "op-100",
  "tenantId": "contoso",
  "connectionId": "orders-db",
  "requestedActions": ["Read"],
  "requestedScope": "orders/2026/08/13"
}
```

The broker verifies the active Attempt, tenant, Item permissions and Workload identity. It grants at most the intersection of the requested scope and current policy.

## Published and consumed events

**Publishes:**

- `ConnectionCreated`, `ConnectionDeleted`
- `CredentialRotated`, `CredentialRevoked`
- `ConnectionHealthChanged`

**Consumes:**

- `ItemDeleted` triggers a check for unused references. Do not delete a shared Connection just because one Item disappears.
- `PermissionChanged` revokes affected grants.
- `OperationFinished` ends grant renewal. Existing grants require expiry or enforcement at the data source.

## How domains collaborate

| Domain | Responsibility |
|---|---|
| Asset | Store the Connection ID, never the secret, in an Item definition. |
| Access | Check effective read and write permissions. |
| Scheduling | Supply a verifiable Operation and Attempt context. |
| Workload | Use the resulting grant to connect directly to the data source. |
| Data plane | Enforce token scope and expiry on internal file and table requests. |

The Connection service stays on the control path. Large transfers go directly between the worker and the source.

## When to split this service

- Extract the credential broker when grant issuance needs higher throughput or stricter isolation than Connection management.
- Deploy a connectivity runtime separately for private networks, proxies or gateways.
- Separate data authorization when row-level rules require independent evaluation and policy updates.
