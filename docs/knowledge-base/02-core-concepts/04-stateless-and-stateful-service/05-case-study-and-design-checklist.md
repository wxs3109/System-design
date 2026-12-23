# State Management Case Studies and Design Checklist

## Shopping cart: where should state live?

| Location | Benefit | Limitation |
|---|---|---|
| Instance memory | Simple, fast reads | Affinity cannot survive process loss or guarantee cross-device access. |
| Client cookie | No server lookup for display | Size and privacy limits. A signature detects modification but does not guarantee current prices. |
| Shared cart store | Cross-device access and recoverability | Remote latency and concurrent merge rules |

A shared cart can use an anonymous cart ID before sign-in and an explicit merge on login. Always revalidate price and availability against their authorities at checkout.

## Video upload: durable multipart progress

An upload can outlast an API instance. Persist the upload ID, completed parts and final object version in storage or a metadata service. Keep API instances replaceable by using them for authorization and scoped upload credentials.

Retry `CompleteUpload` with the original upload ID and part list. Record the result so a retry can return the same object version. Reject a different part list under the same completed ID. See [Video Streaming](../../06-case-design/02-specific-application-system/05-video-streaming/README.md#end-to-end-request-flow).

## Common state management mistakes

| Claim | Missing safeguard |
|---|---|
| Stateless APIs are highly available. | Shared dependencies still need fault isolation and recovery. |
| Sticky sessions preserve state. | Externalize or rebuild state, or explicitly accept a new sign-in. |
| The cache owns the data. | Identify the authoritative store and its backup policy. |
| A lease prevents duplicate execution. | Fence former owners and make commits idempotent. |
| Replicas prevent data loss. | Test backup restoration after accidental deletion. |
| Autoscaling solves growth. | Check downstream quotas, connection limits and hot partitions. |

## State management worksheet

Copy once for each component:

```markdown
- Component and authoritative state:
- Temporary or derived state:
- Scope: request, user, connection, partition or global
- Impact of instance loss:
- Recovery source and time objective:
- Routing and ownership rules:
- Fencing and concurrent writers:
- Migration and connection draining:
- Metrics and recovery tests:
```

## State management checklist

- When success is reported, where is the result durable and across which failure domains?
- Does losing local state affect latency, interrupt a session or violate correctness?
- What happens if the session store is unavailable or affinity breaks?
- How do clients resume after draining without reconnecting all at once?
- Which partitions are hot, and what fences the old owner after reassignment?
- Can snapshot restoration and replay finish within the recovery time objective?
- Can backfill or autoscaling exhaust capacity reserved for live requests?
- Has a restore drill verified the recovered data, not just the backup job?
