# Shared infrastructure systems

These systems serve many applications. Choose a case by the contract a caller needs, then test that contract under load and failure.

## Case Map

| State | Case | Design question |
|---|---|---|
| ✅ | [Load Balancer](01-load-balancer/) | How do health checks and draining affect routing? |
| 🚧 | [API Gateway](02-api-gateway/) | Which policies belong at the API boundary? |
| ✅ | [Distributed Cache](03-distributed-cache/) | What protects the origin during a cold start? |
| ✅ | [Rate Limiter](04-rate-limiter/) | Who spends a shared quota atomically? |
| ✅ | [Object Storage](05-object-storage/) | When are bytes durable and visible? |
| ✅ | [Job Scheduler](06-job-scheduler/) | Who may claim work after a crash? |
| ✅ | [Notification System](07-notification-system/) | What does acceptance prove about delivery? |
| ✅ | [Search Autocomplete](08-search-autocomplete/) | How do trends and removals reach cached results? |
| ✅ | [Web Crawler](09-web-crawler/) | How can a frontier respect host limits at scale? |
| ✅ | [Metrics Monitoring](10-metrics-monitoring/) | How do series limits protect alert evaluation? |
| 🚧 | [Message Queue / Event Stream](11-message-queue-event-stream/) | Who owns progress and what can be replayed? |
| ✅ | [Key-Value Store](12-key-value-store/) | When do quorums overlap and how do replicas converge? |

✅ Full reading path · 🚧 Partial reading path · 📋 Outline only.

## Learning requirements

For each design, trace one request from the caller to the authoritative state. Then ask:

- What do success, failure and timeout mean? Can a retry duplicate work or return stale data?
- What changes when one node, tenant or key exceeds its budget?
- Which state survives a crash, and which can be rebuilt from a log or snapshot?
- How does the data plane behave during a configuration rollout or control-plane outage?
- Which responsibilities stay with the application, such as authorization, idempotency or reconciliation?

For example, a queue can redeliver an invoice job after a crash. The billing service must still prevent a second charge.
