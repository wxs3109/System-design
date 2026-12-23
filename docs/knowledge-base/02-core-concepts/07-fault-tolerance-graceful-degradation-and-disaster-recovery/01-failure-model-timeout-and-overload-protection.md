# Failure Model, Timeout and Overload Protection

## Which failures must the service tolerate?

Before designing for fault tolerance, first identify what faults you want to tolerate. Otherwise "high availability" has no boundaries.

| Failure domain or cause | Examples | Common protections |
|---|---|---|
| Process/container | Crash, memory leak, deadlock | Multiple instances, health check, automatic restart |
| Node | Hardware or operating system failure | Replicas on separate nodes, rescheduling |
| Rack/fault domain | Power supply or network switch failure | Cross-rack placement, anti-affinity |
| Availability Zone | Data center network or power outage | Cross-zone replication, cross-zone load balancing |
| Region | Widespread network or control-plane failure | Cross-region backups, replication and regional failover |
| Dependencies | Slow database, DNS failure, quota exhaustion | Timeouts, circuit breakers, bulkheads and safe fallbacks |
| Data | Accidental deletion, incorrect writes and silent corruption | Point-in-time recovery, immutable backups and reconciliation |
| People and software | Misconfiguration, faulty release or failed key rotation | Canary deployments, rollback, approval and audit |

### Crash-stop and partial failure

A timeout cannot distinguish a crashed process from a slow one. Partial failures include a dependency slowing from 50 ms to five seconds, one-way connectivity between zones, two nodes claiming leadership or incorrect data affecting only some users.

Account for these failure modes:

- Timeouts and unknown outcomes;
- Slow nodes and tail delays;
- Network partitions and split brain;
- Duplicate, lost and out-of-order messages;
- Data corruption rather than just service outage.

## Containing a dependency failure

A dependency failure is usually handled in the following order:

1. **Set a deadline:** bound the entire request.
2. **Limit concurrency and queuing**: Do not let slow dependencies occupy all resources.
3. **Limited retries for safe operations only**: Absorb transient failures.
4. **Open a circuit breaker:** stop calling a persistently failing dependency while it recovers.
5. **Degrade safely:** skip optional features while preserving the critical path.
6. **Restore traffic gradually:** use bounded probes before increasing load.
7. **Replay and reconcile:** repair missing or incorrect results from the affected window.

Immediate, unlimited retries can turn a slow dependency into a site-wide outage.

## How timeouts bound resource use

All remote calls, database queries, and queue waits should be capped. Long timeouts tie up threads, connections and memory. Short timeouts can turn healthy calls into failures and trigger retry storms.

Pass the remaining budget downstream. Cap each nested call below its caller's remaining time to leave room for returning a response:

| Tier | Sample Cap |
|---|---:|
| Client | 3,000 ms |
| API Gateway | 2,500 ms |
| Business Services | 2,000 ms |
| Database | 1,500 ms |

When a caller gives up, cancel downstream work that is no longer useful. A timeout alone does not stop the work or release every resource.

Set separate budgets for user queries, seat reservations, exports and long polling. Persist long jobs and return a task ID. See [safe retries](../06-idempotency-retry-and-deduplication/01-timeout-and-safe-retry.md#first-set-the-end-to-end-deadline).

## Overload Protection: Bounded Queue and Load Shedding

Under sustained overload, an unbounded queue consumes memory and delays failures. Apply these controls before accepting more work:

- Limit connections and concurrency per instance;
- Keep waiting queues short and bounded;
- Enforce quotas by tenant, route and priority;
- Return `429` or `503` when the upper limit is exceeded;
- Reserve capacity for health checks, logins and payment callbacks.

### Load shedding versus rate limiting

- **Rate limiting:** enforce a quota such as 100 requests per second per tenant.
- **Load shedding:** reject lower-priority work as the system approaches saturation. Do not silently drop accepted durable tasks.

Reject excess work early, before it consumes resources at every dependency.

### Example: News Feed backlog recovery

After a feed shard recovers, new posts, retries and backlog compete for capacity. Throttle replay on the affected shard and reserve capacity for live reads and writes. Increase the catch-up rate only while error rates stay low and the oldest pending task gets younger.

## Failure containment checklist

- Which process, node, zone and regional failures must the service tolerate? What about data corruption or operator mistakes?
- What are the deadlines, timeouts and cancellation propagation for each remote call?
- Are queues, connection pools and concurrency bounded? Which requests are rejected at capacity?
- How do live traffic, retries and recovery replay share capacity?
- Is critical capacity reserved by tenant or priority?
