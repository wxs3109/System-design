# Case Study and Design Checklist

## 1. Case: multi-tenant file storage with customer-managed keys

Requirements: enterprise customers upload documents; some require their own KMS key; a tenant leaving must have all data destroyed, including in backups; support staff must not read content; files are indexed for search.

### Design

```mermaid
flowchart TB
  U[Client] -- TLS 1.3 --> GW[Gateway]
  GW -- mTLS --> UP[Upload service]
  UP -- GenerateDataKey ctx=tenant --> KMS["KMS<br/>KEK per tenant<br/>or customer key"]
  UP -- ciphertext + wrapped DEK --> OBJ[(Object storage)]
  UP -- metadata --> META[("Metadata DB<br/>tenant_id, key version")]
  OBJ -->|encrypted file| IDX[Indexer]
  IDX -- Decrypt ctx=tenant --> KMS
  IDX --> SRCH[("Search index<br/>per-tenant, wrapped index key")]
  SUP[Support console] -. metadata only, masked .-> META
  ROT["Rotation / re-wrap job"] --> META
  ROT --> KMS
  ROT -->|update wrapped keys| OBJ
```

| Question | Decision | Reason |
|---|---|---|
| In transit | TLS 1.3 at edge, mTLS internal | Identity + encryption on every hop |
| At rest | Envelope encryption, DEK per file, KEK per tenant | Per-tenant revoke, crypto-shredding |
| BYOK | Tenant KEK may live in customer's KMS; grant to our service role | Customer control; "key unavailable" state handled |
| KMS load | DEK cache: 5 min / 10k uses; batch indexing per tenant | Stay under KMS quotas |
| Search | Separate index DEKs wrapped by the tenant KEK | Search copy not weaker than primary |
| Logs | File names and content never logged; IDs only | Avoid shadow copies |
| Support | Sees metadata (size, type, timestamps), not content; no content access | Least privilege |
| Rotation | Annual KEK rotation, lazy DEK re-wrap; compromise → re-encrypt job | Cheap scheduled rotation |
| Tenant offboarding | Delete files, indexes and plaintext copies. Destroy all plaintext DEK copies, including cached keys, and remove alternate wraps. After the waiting period, irreversibly destroy every version and copy of the tenant KEK. Coordinate destruction of customer-held keys with the customer. | This makes retained backup ciphertext unreadable. If any usable key copy may survive, verify backup erasure or wait for backup expiry before confirming deletion. |

### Walk-through: customer revokes their key

1. Customer disables key in their KMS.
2. After the KMS applies the change, new unwraps fail. Cached DEKs expire within five minutes. Invalidate cached results and pause processing as soon as revocation is known.
3. The service marks the tenant `KEY_UNAVAILABLE`: reads return a clear error, writes are rejected, background jobs for that tenant pause (no retry storms).
4. Alert to the tenant admin and our support; SLO excludes customer-caused unavailability, but this state is measured.
5. Re-enabling the key resumes processing without data migration.

## 2. Common mistakes

| Claim | Missing question | What to add |
|---|---|---|
| "Data is encrypted at rest" | With whose key, and who can decrypt? | Key ownership, KMS policy, audit |
| "We rotate keys yearly" | Does rotation re-encrypt or only re-wrap? Tested? | Rotation runbook, automated job |
| "Secrets are in environment variables" | How rotated and who can read them? | Secrets manager + workload identity |
| "PII is encrypted in the DB" | What about logs, search, warehouse, backups? | Classification-driven pipeline controls |
| "Delete user from DB" | Backups, replicas, derived stores? | Deletion fan-out + crypto-shredding |
| "Hash emails for privacy" | Brute-forceable | Keyed HMAC or tokenization |

## 3. Design checklist

### Transit

- [ ] TLS 1.3 at all public endpoints; HSTS; certificate automation and expiry monitoring.
- [ ] Every termination point listed; re-encryption to origin.
- [ ] Internal traffic encrypted and server identity verified.

### At rest and keys

- [ ] Threat stated per encryption layer.
- [ ] Envelope encryption with KEK in KMS/HSM; encryption context bound.
- [ ] KEK granularity chosen (tenant / data class); BYOK behaviour defined.
- [ ] Rotation scheduled and automated; key version stored with ciphertext; deletion waiting period.
- [ ] KMS outage and throttling behaviour defined; DEK cache bounds documented.
- [ ] Crypto agility: algorithm IDs stored; post-quantum migration plan for long-lived secrets.

### Secrets

- [ ] Workload identity used wherever possible; no static cloud keys in CI.
- [ ] Remaining secrets in a manager, per service and environment, with audit.
- [ ] Zero-downtime overlap rotation exercised regularly.
- [ ] Secret scanning on repos and pipelines; leak runbook.

### Data classification

- [ ] Fields classified at schema level; restricted fields tokenized or field-encrypted.
- [ ] Logs, traces, caches, search and analytics checked for sensitive copies.
- [ ] Retention per class; deletion pipeline with acknowledgement; residency enforced.

## 4. Review questions

- An engineer's laptop with a production DB backup is stolen. What can the thief read?
- A database admin runs `SELECT *` on the users table. What do they see?
- The KMS in your primary region is down for an hour. Which operations still work?
- A customer leaves and demands proof of deletion. What do you show?
- A webhook signing secret is posted publicly. Walk through the next 30 minutes.
