# Envelope Encryption, Key Hierarchy and Rotation

## 1. What problem this solves

Sending every byte through a key management service (KMS) or hardware security module (HSM) adds latency and quota pressure. You want the master key never to leave hardened storage. **Envelope encryption** resolves this: data is encrypted locally with a data key, and only the small data key is encrypted by the master key.

## 2. How it works

```mermaid
sequenceDiagram
  participant App
  participant KMS
  participant Store as Object / DB
  App->>KMS: GenerateDataKey(KEK id, context={tenant:t-7})
  KMS-->>App: DEK plaintext + DEK encrypted under KEK
  App->>App: ciphertext = AES-GCM(DEK, data, AAD)
  App->>Store: Store sealed data, wrapped DEK and key metadata
  App->>App: wipe DEK plaintext (or cache briefly)
  Note over App,Store: Read path
  App->>Store: read record
  Store-->>App: Record with wrapped DEK
  App->>KMS: Decrypt(encrypted DEK, context={tenant:t-7})
  KMS-->>App: DEK plaintext (if caller authorized)
  App->>App: plaintext = AES-GCM-decrypt(DEK, ciphertext, AAD)
```

Store the nonce and authentication tag with the ciphertext, along with the wrapped DEK, KEK identifier and version, algorithm and the metadata needed to reconstruct the authenticated context.

Terms:

- **DEK** (Data Encryption Key): symmetric key that encrypts the data, one per object, file, row batch or tenant.
- **KEK** (Key Encryption Key): wraps DEKs; lives in the KMS/HSM and never leaves it.
- **Root key**: wraps KEKs inside the KMS, HSM-protected in this design.
- **Encryption context / AAD**: non-secret data bound to the operation (`tenant`, `purpose`). KMS policy can require it, and it appears in the KMS audit log, so you can see *which tenant's* data was decrypted.

## 3. Key hierarchy design

```mermaid
flowchart TB
  R[Root key in HSM] --> K1["KEK: tenant t-7"]
  R --> K2["KEK: tenant t-8"]
  R --> K3["KEK: payments-pii"]
  K1 --> D1["DEK per file / batch"]
  K1 --> D2["DEK per file / batch"]
  K3 --> D3[DEK per row group]
```

Granularity is a trade-off:

| KEK scope | Benefit | Cost |
|---|---|---|
| One per service | Simple | Blast radius is everything; no per-tenant revoke |
| **One per tenant** | Crypto-shredding per tenant, customer-managed keys (BYOK/HYOK), per-tenant audit | Many keys; KMS quotas; onboarding step |
| One per data class | Separate access policy for PII vs non-PII | Must classify data correctly |

DEK granularity: per object (object stores do this), per file or block (databases), per tenant-day batch. Finer DEKs reduce what one leaked DEK exposes and reduce usage per key. Enforce nonce uniqueness separately.

### DEK caching

Calling KMS on every read is too slow and too expensive at scale. Cache decrypted DEKs in memory with bounds: max age (minutes), max messages encrypted, max bytes. The cache bounds are a security parameter: cached keys may remain usable after the KMS denies new unwrap requests.

## 4. Rotation

Rotation reasons: limit data under one key, limit the window of an undetected compromise, compliance (often annual), personnel change, and actual compromise.

| Rotation type | Mechanism | Re-encrypt data? |
|---|---|---|
| **KEK rotation (scheduled)** | KMS creates a new key version; new wraps use it; old versions stay to decrypt | No — only DEKs may be re-wrapped lazily |
| **Re-wrap DEKs** | Decrypt encrypted DEK with old KEK version, encrypt with new; data untouched | No, cheap: only small blobs |
| **DEK rotation** | New writes get new DEK | Old data only if required |
| **Compromise of KEK or DEK** | New key, re-encrypt affected data, disable old version after migration | Yes, as a background migration |

Store the key ID and version with every ciphertext. A re-encryption job is a data migration: idempotent, resumable, throttled, verified — the same discipline as [Evolution and data migration](../../05-general-design-patterns/10-evolution-and-data-migration/README.md).

For routine rotation, inventory backups and replicas as well as live data before retiring an old key version. Restore-test the migration and use a deletion waiting period.

## 5. Crypto-shredding

Destroying a tenant-specific KEK can make retained ciphertext unreadable only if all copies of that key, alternative wraps and plaintext DEKs become unusable. Account for backups, escrow, caches and customer-held keys. Delete plaintext copies in logs, indexes and exports separately. Disabling a key reversibly is not erasure.

## 6. Customer-managed keys (BYOK / HYOK)

Enterprise customers may require the KEK in **their** KMS account. Your service calls their key for every DEK unwrap. Consequences to design for:

- The customer can revoke access at any time → your service must surface a clear "key unavailable" state, not corrupt data or loop on retries.
- Their KMS availability and latency become part of your SLO; DEK caching hides short blips.
- Per-tenant key latency differences must not starve other tenants' workers (bulkheads).

## 7. Failure modes

| Failure | Effect | Mitigation |
|---|---|---|
| KMS regional outage | Reads of uncached DEKs fail | Serve only authorized cached reads, use an approved recovery endpoint or return a clear error |
| KMS throttling during cold start or failover | Thundering herd of Decrypt calls | Cache warmup, jittered retries, per-tenant DEK reuse |
| Lost key version | Permanent data loss | Deletion waiting period, key-usage scans before disabling |
| Encryption context mismatch after refactor | Decrypt fails for old data | Treat context as schema; version it |
| Plaintext DEK logged | Total compromise of that data | Never log key material; redact in SDK wrappers |
