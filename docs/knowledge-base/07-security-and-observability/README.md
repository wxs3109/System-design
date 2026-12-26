# Security and Observability

Your system works. Two questions are left, and they come up in nearly every interview at the end: *Is it safe? And how do you notice when it breaks?*

This stage has short answers to both. You do not need to be an expert for either of them.

## One request, looked at twice

Mia, who works for Nordwind, opens the sales report of her company. Go along with the request:

| Step | Is it safe? | How do you notice a problem? |
|---|---|---|
| Her browser sends the request | [Encrypted on the way](02-encryption-and-key-management/01-encryption-in-transit-and-at-rest.md) | [The browser reports errors](04-logs-metrics-and-tracing/04-telemetry-pipeline-case-study-and-checklist.md) |
| The gateway takes it | [Who are you?](01-authentication-and-authorization/01-identities-sessions-and-tokens.md) and [not too often](03-abuse-prevention-and-rate-limiting/01-rate-limiting-dimensions-algorithms-and-quotas.md) | It gets a [number](04-logs-metrics-and-tracing/02-structured-logs-correlation-and-sampling.md) that all services write down |
| The report service loads it | [Does this report belong to Nordwind, and may Mia see it?](01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md) | [How many, how many errors, how long?](04-logs-metrics-and-tracing/01-signals-what-logs-metrics-and-traces-answer.md) |
| The database gives the data | [Encrypted on the disk](02-encryption-and-key-management/02-envelope-encryption-key-hierarchy-and-rotation.md) | Is there a queue for connections? |
| Mia sees the report | – | [Was it good? Quick, and not from yesterday?](05-sli-slo-and-sla/01-choosing-slis-availability-latency-correctness-and-freshness.md) |

The most important cell of the whole table is the third one on the left. Most leaks between customers happen because somebody checked *who* is asking, and forgot to check *whether it is his*.

## What to read

**For an interview, read these four first:**

1. [Sessions and tokens](01-authentication-and-authorization/01-identities-sessions-and-tokens.md)
2. [Who may do what](01-authentication-and-authorization/04-authorization-models-tenant-isolation-and-audit.md)
3. [How much is allowed?](03-abuse-prevention-and-rate-limiting/01-rate-limiting-dimensions-algorithms-and-quotas.md)
4. [Metrics](04-logs-metrics-and-tracing/01-signals-what-logs-metrics-and-traces-answer.md)

After that, topic by topic. Each one ends with a small task of your own:

| Safe | Notice and repair |
|---|---|
| 1. [Authentication and authorization](01-authentication-and-authorization/README.md) | 4. [Logs, metrics and traces](04-logs-metrics-and-tracing/README.md) |
| 2. [Encryption and keys](02-encryption-and-key-management/README.md) | 5. [SLI, SLO and SLA](05-sli-slo-and-sla/README.md) |
| 3. [Abuse and rate limiting](03-abuse-prevention-and-rate-limiting/README.md) | 6. [Alarms and incidents](06-alerting-and-incident-response/README.md) |

**In an interview, one sentence is often enough.** For example: "The company comes from the login and is part of every query. I would measure how many reports open within a second, and call somebody if we lose the error budget too fast." If the interviewer wants more, he will ask.
