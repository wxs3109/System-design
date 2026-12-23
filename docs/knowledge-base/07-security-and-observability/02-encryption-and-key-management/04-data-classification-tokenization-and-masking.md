# Data Classification, Tokenization and Masking

## 1. What problem this solves

Encrypting the primary database is easy. Sensitive data, however, spreads: it is copied into logs, traces, caches, search indexes, event streams, analytics warehouses, ML features, support tools and third-party SaaS. Classification decides **which data needs which protection everywhere it flows**.

## 2. Classification levels

| Level | Examples | Baseline controls |
|---|---|---|
| Public | Marketing pages, public product catalogue | Integrity only |
| Internal | Internal metrics, non-sensitive config | Authenticated access |
| Confidential | Customer content, emails, order history | Tenant isolation, access logging, encryption at rest |
| Restricted | Payment card data (PCI DSS), government IDs, health data, credentials, precise location | Field-level encryption or tokenization, need-to-know access, never in logs, strict retention |

Classify at the **schema**: annotate fields (`@pii`, `@restricted`) in API specs, protobuf options or data catalog tags. Tools (log redactors, warehouse loaders, DLP scanners) read these annotations so protection follows the field.

## 3. Techniques

| Technique | What it is | Reversible? | Use when |
|---|---|---|---|
| Field-level encryption | Encrypt the value with a DEK (envelope) | Yes, with key | Need the real value later, by few services |
| Deterministic encryption | Same input → same ciphertext (AES-SIV) | Yes | Equality lookup on encrypted field; leaks equality |
| **Tokenization** | Replace value with a random token; mapping in a vault | Yes, via vault | Card numbers, IDs; can reduce exposure |
| Format-preserving encryption | Ciphertext has same format (NIST SP 800-38G FF1) | Yes | Legacy systems expecting a format |
| Keyed hashing (HMAC) / pseudonymization | `HMAC(key, email)` | Not directly reversible | Joins in analytics without raw identity |
| Masking | `**** **** **** 4242` for display | No | UI, support tools |
| Redaction | Remove field entirely | No | Logs, traces, error reports |
| Aggregation | Release statistics for groups | Not a guarantee of anonymity | Analytics with disclosure controls |

Plain unsalted hashing of low-entropy data (phone numbers, emails) is **not** anonymization: it can be brute-forced. Use a keyed HMAC with the key managed like any other.

## 4. Tokenization architecture

```mermaid
flowchart TB
  C[Checkout client] -- card number --> TV[Token vault]
  TV -- tok_8f2a --> C
  C -- tok_8f2a --> ORD[Order service]
  ORD --> DB[("Orders DB<br/>stores token only")]
  ORD -- tok_8f2a --> PAY[Payment adapter]
  PAY -- detokenize --> TV
  TV -- card number --> PSP[Payment provider]
```

In this design the vault forwards card data to the payment provider. Orders, analytics and support see only tokens. Restrict vault access, audit it and plan for outages. Tokenization alone does not determine compliance scope. Optional design prompt: [Payment processing](../../06-case-design/02-specific-application-system/09-payment-processing/README.md).

## 5. Keeping sensitive data out of observability

- **Allowlist, not denylist**, for log fields: log known-safe fields; unknown objects are not serialized wholesale.
- Redaction in the logging library and again in the collection pipeline (OpenTelemetry Collector processors can drop or hash attributes).
- Never log request/response bodies of authentication or payment endpoints.
- Trace attributes: use IDs, not names or emails. OpenTelemetry semantic conventions avoid capturing headers by default; keep it that way for `Authorization` and `Cookie`.
- See [Structured Logs, Correlation and Sampling](../04-logs-metrics-and-tracing/02-structured-logs-correlation-and-sampling.md#5-retention-cost-and-privacy).

## 6. Retention and deletion

Define retention and deletion rules for each purpose, jurisdiction and contractual obligation. Account for any required holds.

- Retention per class and per store, enforced by TTL or lifecycle policies, not manual jobs.
- A **deletion pipeline** that fans out a "delete user X" event to every store holding their data, with per-store acknowledgement and a reconciliation report.
- Crypto-shredding for backups (per-tenant or per-user keys, see [Envelope Encryption, Key Hierarchy and Rotation](02-envelope-encryption-key-hierarchy-and-rotation.md#5-crypto-shredding)).
- Data residency: restricted data pinned to regions; cross-region replication and analytics exports must respect it.

## 7. Failure modes

| Failure | Example | Mitigation |
|---|---|---|
| Shadow copies | Search index holds plaintext email | Classification-aware pipelines; DLP scans |
| Over-broad support tools | Agents can view full card numbers | Masking by default, reveal with reason + audit |
| Analytics joins re-identify users | Pseudonymized IDs + ZIP + birth date | Minimize quasi-identifiers; aggregation thresholds |
| Deletion misses a store | Erased user still in recommendations features | Registry of stores per data class; deletion SLA monitoring |
| Test data from production | Real PII in staging | Synthetic or masked datasets only |
