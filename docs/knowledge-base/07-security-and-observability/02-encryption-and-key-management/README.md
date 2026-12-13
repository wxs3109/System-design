# Encryption and Key Management

Encryption is cheap; **key management** is the design problem. Algorithms like AES-GCM and TLS 1.3 are solved and fast. What breaks real systems is where keys live, who can use them, how they rotate, how secrets reach workloads, and how sensitive data is kept out of places it should not be (logs, analytics, backups).

Answers in this chapter:

- What "encrypted in transit" and "encrypted at rest" actually protect against, and what they do not;
- Envelope encryption, key hierarchies, KMS/HSM, rotation and crypto-shredding;
- How secrets and certificates are issued, delivered and rotated without outages;
- How data classification drives tokenization, masking and field-level encryption.

## Chapter Navigation

1. [Encryption in transit and at rest](01-encryption-in-transit-and-at-rest.md)
2. [Envelope Encryption, Key Hierarchy and Rotation](02-envelope-encryption-key-hierarchy-and-rotation.md)
3. [Secrets, Certificates and Trust Boundaries](03-secrets-certificates-and-trust-boundaries.md)
4. [Data Classification, Tokenization and Masking](04-data-classification-tokenization-and-masking.md)
5. [Case Study and Design Checklist](05-case-study-and-design-checklist.md)

## One minute judgment method

1. Which **threat** is each encryption layer for: network sniffing, stolen disk, rogue DBA, compromised app server, cloud operator, legal deletion?
2. Where is the **key**, and which identities can call `decrypt`? If the app can decrypt everything, a compromised app reads everything.
3. How do you **rotate** a key, a secret or a certificate without downtime, and when was it last done?
4. How long would a **leaked secret** stay usable, and how would you know it leaked?
5. Which fields are **sensitive**, and which systems (logs, analytics, search, backups, third parties) receive copies of them?

## Core trade-offs

| Choice | Protects against | Costs |
|---|---|---|
| Disk / storage-service encryption (provider-managed key) | Stolen media, decommissioned disks | Nothing against anyone with API access |
| Customer-managed key (CMK) in KMS | Above + you control revoke/rotate, audit of key use | KMS dependency, availability coupling |
| Application/field-level encryption | DBAs, DB backups, analytics copies | No server-side query on ciphertext; key distribution |
| Tokenization vault | Sensitive data leaving the vault boundary | Vault is tier-0 and a hot spot |
| HSM-backed keys | Key extraction even by admins | Cost, throughput limits |

## A principle

Encryption converts a **data protection** problem into an **access control on keys** problem. If you cannot answer "who can decrypt this, and where is that logged?", the encryption adds compliance but not much security.

Related: [Authentication and Authorization](../01-authentication-and-authorization/README.md), [Object storage](../../06-case-design/01-common-basic-system/05-object-storage/README.md), [Multi-tenant data platform](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/README.md).
