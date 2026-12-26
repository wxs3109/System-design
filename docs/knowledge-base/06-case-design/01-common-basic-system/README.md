# Basic systems

These systems are used by *other programs*, not by people. A shop uses a cache, a scheduler, a rate limiter. So the question is always: what can the caller rely on, and what must it do itself?

**Worth your own practice:**

| Case | The question |
|---|---|
| [Rate limiter](04-rate-limiter/README.md) | How do many machines count together? |
| [Job scheduler](06-job-scheduler/README.md) | Who goes on with the work when a machine breaks? |
| [Notification](07-notification-system/README.md) | How do you send a million messages through other companies? |
| [Key-value store](12-key-value-store/README.md) | What happens when the copies are not equal? |

**Three pages each:**

| Case | The question |
|---|---|
| [Load balancer](01-load-balancer/README.md) | Which server gets the next request? |
| [API gateway](02-api-gateway/README.md) | What is checked at the door, and what is not? |
| [Distributed cache](03-distributed-cache/README.md) | Why can a broken cache break the database? |
| [Object storage](05-object-storage/README.md) | How do you keep files safe for years? |
| [Search autocomplete](08-search-autocomplete/README.md) | How do you answer after each letter? |
| [Metrics monitoring](10-metrics-monitoring/README.md) | How do you save a million numbers per second? |
| [Event stream](11-message-queue-event-stream/README.md) | How can 20 readers read the same messages? |

**One page, only for reading:** [web crawler](09-web-crawler/README.md).
