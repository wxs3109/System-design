# Fault Tolerance, Graceful Degradation and Disaster Recovery

When a component fails, limit the impact, preserve critical invariants and restore verifiable service within the recovery target.

## Recovery lessons

1. [Failure Model, Timeout and Overload Protection](01-failure-model-timeout-and-overload-protection.md)
2. [Bulkhead, Circuit Breaker & Graceful Degradation](02-bulkhead-circuit-breaker-and-graceful-degradation.md)
3. [Replication, Failover and Disaster Recovery](03-replication-failover-and-disaster-recovery.md)
4. [Recovery Drills, Observability and Case Studies](04-recovery-drill-observability-and-case-studies.md)

## From failure to recovery

1. Identify the failure domain and protect healthy paths with deadlines, bounded resources and isolation.
2. Retry only safe operations. Degrade optional features rather than guessing authorization, payment or inventory outcomes.
3. Restore authoritative data first. Online replicas help with node loss, but accidental deletion and corruption may require backups.
4. Rebuild derived views and caches. Reconcile affected records and compare actual data loss and downtime with recovery objectives.

Apply the sequence to a failed gateway dependency, a feed shard backlog, a lost inventory primary or an accidental table deletion.
