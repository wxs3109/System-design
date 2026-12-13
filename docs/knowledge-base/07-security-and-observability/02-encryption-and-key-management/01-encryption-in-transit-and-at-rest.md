# Encryption in transit and at rest

## 1. What problem this solves

Data is exposed in three states: **moving** over networks, **resting** on disks, backups and object stores, and **in use** in memory. Each has different attackers and different controls. A design should name, per hop and per store, which control applies.

## 2. In transit: TLS

Use TLS 1.3 (RFC 8446) everywhere, TLS 1.2 only with modern AEAD cipher suites for legacy clients. TLS 1.3 gives forward secrecy by default (ephemeral ECDHE), a 1-RTT handshake, and 0-RTT resumption (with replay risk: only for idempotent requests).

```mermaid
flowchart LR
  U[Client] -- TLS 1.3 public cert --> CDN[CDN / Edge]
  CDN -- TLS re-encrypt --> LB[Load Balancer]
  LB -- TLS or mTLS --> APP[Service]
  APP -- mTLS --> SVC[Internal service]
  APP -- TLS --> DB[(Database)]
```

Design points:

- **TLS termination points are trust boundaries**. At a CDN or L7 load balancer the plaintext is visible to that component; re-encrypt to the origin. Every termination point holds a private key that must be managed.
- **HSTS** (`Strict-Transport-Security`, with preload for public domains) stops downgrade to HTTP.
- **Internal traffic** is encrypted too — usually by mTLS which also provides identity (see [Service-to-Service Identity and mTLS](../01-authentication-and-authorization/03-service-to-service-identity-and-mtls.md)). Database and cache connections must verify server certificates; `sslmode=require` without verification is vulnerable to MITM.
- **Certificate automation** with ACME (RFC 8555) for public certs; public TLS certificate lifetimes are being reduced by CA/Browser Forum ballot SC-081 stepwise to 47 days by 2029, so manual renewal is no longer viable.
- **Cost**: modern CPUs with AES-NI make symmetric encryption negligible; the handshake is the expensive part. Use connection pooling, keep-alive and session resumption.

## 3. At rest: the layers

| Layer | Who holds the key | Defends against | Does not defend against |
|---|---|---|---|
| Full-disk / volume encryption | Platform | Stolen or discarded disks | Anyone who can read via the OS or service |
| Storage-service encryption (DB TDE, object store SSE) | Provider or your KMS key | Media theft, some provider-insider risk | Anyone with DB/API access |
| Customer-managed key (CMK) | Your KMS | Same, plus: revoke key → data unreadable; key usage audited | App or DBA with legitimate access |
| Application / field-level encryption | Your app via KMS | DBAs, backups, replicas, analytics exports, log dumps | A compromised app holding decrypt permission |
| Client-side / end-to-end encryption | End user devices | The service provider itself | Compromised endpoints; loses server-side features |

Pick the layer that matches the threat. "Encrypted at rest" with platform keys is table stakes and mostly a compliance checkbox; field-level encryption is what protects a social security number from an analyst running `SELECT *` on a replica.

## 4. Algorithms (current guidance)

- Symmetric: **AES-256-GCM** or **ChaCha20-Poly1305** (AEAD — confidentiality plus integrity). Never ECB; never CBC without MAC.
- GCM nonces must never repeat under the same key; with random 96-bit nonces, rotate the key well before 2³² encryptions (NIST SP 800-38D). Envelope encryption naturally solves this by using a fresh data key per object.
- Associated data (AAD): bind ciphertext to its context (`tenant_id`, `record_id`, column) so a ciphertext copied to another row fails to decrypt.
- Hashing passwords: **Argon2id**, scrypt or bcrypt with per-user salt (OWASP Password Storage Cheat Sheet) — not encryption, not SHA-256.
- Signatures: ECDSA P-256, Ed25519, RSA ≥ 2048 (3072 for long-lived).
- **Post-quantum**: NIST published ML-KEM (FIPS 203) and ML-DSA (FIPS 204) in 2024. Hybrid key exchange (X25519 + ML-KEM) is already deployed in major browsers and CDNs to defeat "harvest now, decrypt later". Design for **crypto agility**: algorithm identifiers stored with ciphertext and keys, so algorithms can change.
- Never invent crypto; use vetted libraries (libsodium, Tink, platform SDKs).

## 5. In use

Memory is plaintext. Mitigations: minimize data held in memory, do not dump core files with secrets to shared storage, and for very sensitive workloads use **confidential computing** (TEE such as AMD SEV-SNP, Intel TDX) with remote attestation before releasing keys.

## 6. Failure modes

- **Termination without re-encryption**: CDN → origin over plain HTTP inside "trusted" network.
- **Certificate expiry outage** — one of the most common self-inflicted outages. Monitor days-to-expiry for every endpoint, alert at 30/14/7 days, automate renewal.
- **Unverified internal TLS** (skip-verify flags left from debugging).
- **Backups and snapshots** encrypted with a different (or no) key, or copied to another account without key access controls.
- **Search indexes, caches, logs and analytics copies** holding plaintext of fields encrypted in the primary DB — see [Data Classification, Tokenization and Masking](04-data-classification-tokenization-and-masking.md).

[Return to the entrance of this chapter](README.md) · [Next section: Envelope Encryption, Key Hierarchy and Rotation](02-envelope-encryption-key-hierarchy-and-rotation.md)
