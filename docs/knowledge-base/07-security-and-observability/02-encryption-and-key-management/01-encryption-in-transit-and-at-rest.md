# Encryption in transit and at rest

## 1. What problem this solves

Data is exposed in three states: **moving** over networks, **resting** on disks, backups and object stores, and **in use** in memory. Each has different attackers and different controls. A design should name, per hop and per store, which control applies.

## 2. In transit: TLS

Prefer TLS 1.3 with ephemeral key exchange. If legacy clients require TLS 1.2, use a vetted modern configuration. Disable early data unless the application explicitly tolerates replay.

```mermaid
flowchart TB
  U[Client] -- TLS 1.3 public cert --> CDN["CDN / Edge"]
  CDN -- TLS re-encrypt --> LB[Load Balancer]
  LB -- TLS or mTLS --> APP[Service]
  APP -- mTLS --> SVC[Internal service]
  APP -- TLS --> DB[(Database)]
```

Design points:

- **TLS termination points are trust boundaries**. At a CDN or L7 load balancer the plaintext is visible to that component; re-encrypt to the origin. Every termination point holds a private key that must be managed.
- **HSTS** (`Strict-Transport-Security`, with preload for public domains) stops downgrade to HTTP.
- **Internal traffic** is encrypted too — usually by mTLS which also provides identity (see [Service-to-Service Identity and mTLS](../01-authentication-and-authorization/03-service-to-service-identity-and-mtls.md)). Database and cache connections must verify server certificates; `sslmode=require` without verification is vulnerable to MITM.
- **Certificate automation:** automate issuance and renewal, verify the deployed certificate and monitor expiry.
- **Cost:** measure handshake and bulk transfer overhead separately. Reuse connections where possible.

## 3. At rest: the layers

| Layer | Who holds the key | Defends against | Does not defend against |
|---|---|---|---|
| Full-disk / volume encryption | Platform | Stolen or discarded disks | Anyone who can read via the OS or service |
| Storage-service encryption (DB TDE, object store SSE) | Provider or your KMS key | Media theft, some provider-insider risk | Anyone with DB/API access |
| Customer-managed key (CMK) | Your KMS | Same threats as storage-service encryption, plus customer control: the KMS audits key use and blocks new unwraps once revocation takes effect. Cached data keys may still work briefly. | App or DBA with legitimate access |
| Application / field-level encryption | Your app via KMS | Readers of ciphertext-only database copies and backups | A compromised app holding decrypt permission |
| Client-side / end-to-end encryption | End user devices | The service provider itself | Compromised endpoints; loses server-side features |

Pick the layer that matches the threat. "Encrypted at rest" with platform keys is table stakes and mostly a compliance checkbox; field-level encryption is what protects a social security number from an analyst running `SELECT *` on a replica.

## 4. Algorithms (current guidance)

- Symmetric: **AES-256-GCM** or **ChaCha20-Poly1305** (AEAD — confidentiality plus integrity). Never ECB; never CBC without MAC.
- Use vetted library APIs that manage nonces and enforce per-key usage limits. A fresh data key per object does not remove the need for unique nonces across chunks encrypted under that key.
- Associated data (AAD): bind ciphertext to its context (`tenant_id`, `record_id`, column) so a ciphertext copied to another row fails to decrypt.
- Hashing passwords: **Argon2id**, scrypt or bcrypt with per-user salt (OWASP Password Storage Cheat Sheet) — not encryption, not SHA-256.
- Signatures: ECDSA P-256, Ed25519, RSA ≥ 2048 (3072 for long-lived).
- **Crypto agility:** record algorithm and key versions so long-lived data can migrate as platform guidance changes.
- **Post-quantum migration:** attackers can record traffic today in the hope of decrypting it later. For secrets that must stay confidential for years, plan a move to hybrid key exchange, such as X25519 combined with ML-KEM (FIPS 203). Plan the transition to post-quantum signatures such as ML-DSA (FIPS 204) separately.
- Never invent crypto; use vetted libraries (libsodium, Tink, platform SDKs).

## 5. In use

Applications often process plaintext in memory. Mitigations: minimize data held in memory, do not dump core files with secrets to shared storage, and for very sensitive workloads use **confidential computing** (TEE such as AMD SEV-SNP, Intel TDX) with remote attestation before releasing keys.

## 6. Failure modes

- **Termination without re-encryption**: CDN → origin over plain HTTP inside "trusted" network.
- **Certificate expiry outage** — one of the most common self-inflicted outages. Monitor days-to-expiry for every endpoint, alert at 30/14/7 days, automate renewal.
- **Unverified internal TLS** (skip-verify flags left from debugging).
- **Backups and snapshots** encrypted with a different (or no) key, or copied to another account without key access controls.
- **Search indexes, caches, logs and analytics copies** holding plaintext of fields encrypted in the primary DB — see [Data Classification, Tokenization and Masking](04-data-classification-tokenization-and-masking.md).
