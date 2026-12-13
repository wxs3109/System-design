# Envelope Encryption, Key Hierarchy and Rotation

## 1. What problem this solves

You cannot send every byte to a KMS or HSM: they are rate-limited (thousands of ops/s per key), add milliseconds of latency, and limit payload size (a few KB). Yet you want the master key never to leave hardened storage. **Envelope encryption** resolves this: data is encrypted locally with a data key, and only the small data key is encrypted by the master key.

## 2. How it works

```mermaid
sequenceDiagram
  participant App
  participant KMS
  participant Store as Object / DB
  App->>KMS: GenerateDataKey(KEK id, context={tenant:t-7})
  KMS-->>App: DEK plaintext + DEK encrypted under KEK
  App->>App: ciphertext = AES-GCM(DEK, data, AAD)
  App->>Store: write {ciphertext, encrypted DEK, KEK id + version, alg}
  App->>App: wipe DEK plaintext (or cache briefly)
  Note over App,Store: Read path
  App->>Store: read record
  App->>KMS: Decrypt(encrypted DEK, context={tenant:t-7})
  KMS-->>App: DEK plaintext (if caller authorized)
  App->>App: plaintext = AES-GCM-decrypt(DEK, ciphertext, AAD)
```

Terms:

- **DEK** (Data Encryption Key): symmetric key that encrypts the data, one per object, file, row batch or tenant.
- **KEK** (Key Encryption Key): wraps DEKs; lives in the KMS/HSM and never leaves it.
- **Root key**: wraps KEKs inside the KMS, typically HSM-protected (FIPS 140-3 validated).
- **Encryption context / AAD**: non-secret data bound to the operation (`tenant`, `purpose`). KMS policy can require it, and it appears in the KMS audit log, so you can see *which tenant's* data was decrypted.

## 3. Key hierarchy design

```mermaid
flowchart TB
  R[Root key in HSM] --> K1[KEK: tenant t-7]
  R --> K2[KEK: tenant t-8]
  R --> K3[KEK: payments-pii]
  K1 --> D1[DEK per file / batch]
  K1 --> D2[DEK per file / batch]
  K3 --> D3[DEK per row group]
```

Granularity is a trade-off:

| KEK scope | Benefit | Cost |
|---|---|---|
| One per service | Simple | Blast radius is everything; no per-tenant revoke |
| **One per tenant** | Crypto-shredding per tenant, customer-managed keys (BYOK/HYOK), per-tenant audit | Many keys; KMS quotas; onboarding step |
| One per data class | Separate access policy for PII vs non-PII | Must classify data correctly |

DEK granularity: per object (object stores do this), per file or block (databases), per tenant-day batch. Finer DEKs reduce what one leaked DEK exposes and avoid GCM nonce limits.

### DEK caching

Calling KMS on every read is too slow and too expensive at scale. Cache decrypted DEKs in memory with bounds: max age (minutes), max messages encrypted, max bytes. Libraries such as the AWS Encryption SDK implement this. The cache bounds are a security parameter: they cap how long a key revocation takes to bite.

## 4. Rotation

Rotation reasons: limit data under one key, limit the window of an undetected compromise, compliance (often annual), personnel change, and actual compromise.

| Rotation type | Mechanism | Re-encrypt data? |
|---|---|---|
| **KEK rotation (scheduled)** | KMS creates a new key version; new wraps use it; old versions stay to decrypt | No — only DEKs may be re-wrapped lazily |
| **Re-wrap DEKs** | Decrypt encrypted DEK with old KEK version, encrypt with new; data untouched | No, cheap: only small blobs |
| **DEK rotation** | New writes get new DEK | Old data only if required |
| **Compromise of KEK or DEK** | New key, re-encrypt affected data, disable old version after migration | Yes, as a background migration |

Store the key ID and version with every ciphertext. A re-encryption job is a data migration: idempotent, resumable, throttled, verified — the same discipline as [Evolution and data migration](../../05-general-design-patterns/10-evolution-and-data-migration/README.md).

Never delete an old key version until a scan proves no data still references it. Deleting a key is irreversible data deletion; KMS services enforce a waiting period (e.g. 7–30 days) for exactly this reason.

## 5. Crypto-shredding

To delete a tenant's data from every backup and replica — which is otherwise practically impossible — destroy that tenant's KEK. All their DEKs, and therefore all their ciphertext, become unreadable. This supports contract termination and "right to erasure" requests, provided the data was never stored in plaintext elsewhere (logs, search indexes, analytics).

## 6. Customer-managed keys (BYOK / HYOK)

Enterprise customers may require the KEK in **their** KMS account. Your service calls their key for every DEK unwrap. Consequences to design for:

- The customer can revoke access at any time → your service must surface a clear "key unavailable" state, not corrupt data or loop on retries.
- Their KMS availability and latency become part of your SLO; DEK caching hides short blips.
- Per-tenant key latency differences must not starve other tenants' workers (bulkheads).

## 7. Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| KMS regional outage | Reads of uncached DEKs fail | DEK caching, multi-region keys, regional KMS endpoints, degrade to read-only |
| KMS throttling during cold start or failover | Thundering herd of Decrypt calls | Cache warmup, jittered retries, per-tenant DEK reuse |
| Lost key version | Permanent data loss | Deletion waiting period, key-usage scans before disabling |
| Encryption context mismatch after refactor | Decrypt fails for old data | Treat context as schema; version it |
| Plaintext DEK logged | Total compromise of that data | Never log key material; redact in SDK wrappers |

[Previous section: Encryption in transit and at rest](01-encryption-in-transit-and-at-rest.md) · [Return to the entrance of this chapter](README.md) · [Next section: Secrets, Certificates and Trust Boundaries](03-secrets-certificates-and-trust-boundaries.md)
