# Secrets, Certificates and Trust Boundaries

## 1. What problem this solves

Every system has secrets: database passwords, third-party API keys, signing keys, TLS private keys, webhook secrets. They leak through source control, container images, environment dumps, CI logs, crash reports and screenshots. The design goal is: **fewer secrets, shorter lifetimes, narrower scope, and a rotation path that is exercised regularly**.

## 2. The secret elimination ladder

Prefer the highest rung available:

1. **No secret** — workload identity: the platform attests the workload and the target trusts that identity (cloud managed identity, OIDC federation from CI to cloud, SPIFFE). Nothing to leak.
2. **Dynamic, short-lived secret** — a secrets manager mints a per-workload database credential valid for one hour (e.g. Vault dynamic secrets), revoked automatically.
3. **Static secret in a secrets manager** — fetched at runtime by an authorized identity, rotated on schedule, access audited.
4. **Secret in environment or config injected at deploy** — tolerable if sourced from a manager and not baked into images.
5. **Secret in source code or image** — never.

## 3. Secrets manager architecture

```mermaid
flowchart LR
  subgraph Workload
    A[App] -- reads file / SDK --> AG[Agent / CSI driver]
  end
  AG -- workload identity --> SM[Secrets Manager]
  SM -- envelope encrypted --> KMS[KMS]
  SM -- audit --> LOG[(Audit log)]
  ROT[Rotation function] --> SM
  ROT --> DB[(Database: create new credential)]
```

Design points:

- Authentication to the secrets manager uses **workload identity** — otherwise you have a "secret zero" problem.
- Fetch at **startup and on change**; cache in memory; tolerate the manager being briefly unavailable (serve cached value).
- Do not put secrets in **environment variables** when avoidable: they are inherited by child processes and appear in crash dumps and `/proc`. Files on a memory-backed volume or SDK fetch are better.
- **Per-environment, per-service** secrets. A shared "prod DB password" used by ten services cannot be rotated or attributed.

## 4. Zero-downtime rotation

Rotation fails when the consumer and the provider switch at different times. Use **two valid credentials** during overlap:

```text
t0  credential A active
t1  create credential B at provider (both valid)
t2  publish B to secrets manager as current; A as previous
t3  consumers reload, start using B (wait > max cache TTL + deploy time)
t4  verify no usage of A (provider logs / last-used)
t5  revoke A
```

The same pattern applies to JWT signing keys (JWKS with two keys), webhook signing secrets (send signatures with both), API Keys (multiple active keys per client), and TLS trust bundles (publish new CA before issuing from it).

Rotation that has never run is a rotation that will fail during an incident. Automate it and run it on a schedule so it is a routine path, not an emergency one.

## 5. Certificates and PKI

| Use | Issuer | Lifetime | Rotation |
|---|---|---|---|
| Public web endpoints | Public CA via ACME | ≤ 90 days, trending to 47 | Automatic (cert-manager, managed LB certs) |
| Internal mTLS | Private CA / mesh CA / SPIRE | Hours | Continuous, automatic |
| Code / artifact signing | Dedicated signing keys in HSM, or keyless (Sigstore) | Varies | Key ceremony; transparency logs |
| Client devices | Device CA | Months | Re-enrolment flow |

- Keep the **root CA offline** or in an HSM; issue from intermediates so an intermediate can be revoked.
- **Inventory** every certificate with owner and expiry; certificate expiry is a classic outage source.
- Certificate Transparency logs let you detect mis-issuance for your domains; monitor them.

## 6. Trust boundaries

A trust boundary is any point where data or control crosses between components with different privilege. Draw them explicitly in a design (threat modelling, e.g. STRIDE):

```mermaid
flowchart LR
  subgraph Internet[Untrusted]
    U[Users / bots]
  end
  subgraph Edge[Edge zone]
    CDN[CDN / WAF] --> GW[API Gateway]
  end
  subgraph App[Application zone]
    S1[Services]
  end
  subgraph Data[Data zone]
    DB[(Databases)]
    KMS[KMS / Secrets]
  end
  subgraph Ops[Operator zone]
    OPS[Admin consoles, CI/CD]
  end
  U --> CDN
  GW --> S1
  S1 --> DB
  S1 --> KMS
  OPS -. privileged .-> S1
  OPS -. privileged .-> DB
```

At every arrow ask: is the caller authenticated, is input validated, is the channel encrypted, is the action authorized and audited? The operator zone and **CI/CD pipeline** are frequently the weakest boundary: a pipeline that can deploy to production can exfiltrate every secret. Protect it with OIDC federation (no static cloud keys), protected branches, required reviews, signed artifacts and provenance (SLSA).

## 7. Leak response

1. Detect: secret scanning in repos and CI, provider alerts (many vendors scan public GitHub for their key formats), anomaly on secret usage.
2. Revoke/rotate immediately — assume it was used.
3. Investigate usage through provider and audit logs.
4. Remove from history only after rotation; history rewriting is not remediation.

## 8. Failure modes

- Secret manager outage at deploy time blocks all new pods → cache, regional replicas, startup grace.
- Rotation job rotates the credential but a long-lived connection pool still uses the old one → re-establish connections or keep overlap long enough.
- Same secret used across environments → staging compromise equals production compromise.
- Secrets printed in error messages or debug logs → structured logging with redaction (see [Structured Logs, Correlation and Sampling](../04-logs-metrics-and-tracing/02-structured-logs-correlation-and-sampling.md)).

[Previous section: Envelope Encryption, Key Hierarchy and Rotation](02-envelope-encryption-key-hierarchy-and-rotation.md) · [Return to the entrance of this chapter](README.md) · [Next section: Data Classification, Tokenization and Masking](04-data-classification-tokenization-and-masking.md)
