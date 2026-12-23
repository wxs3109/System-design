# Optional: provider routing, failover and quotas

Read only after the [main line](../01-notification-system-the-main-line-of-progressive-design.md).

## 1. Routing table

Per channel and region, an ordered list of provider accounts with weights, limits and cost, published as a versioned snapshot to dispatchers (control plane off the request path, like the [Rate Limiter](../../04-rate-limiter/README.md) rule snapshots).

| Field | Example |
|---|---|
| Channel, region | SMS, US |
| Providers | A weight 70, B weight 30 |
| Limit | A 3,000/s, B 1,500/s |
| Categories | OTP may use both; marketing only A |
| Cost | per-message price for budget checks |

Weighted routing keeps B warm; a cold standby fails exactly when needed (expired credentials, unverified sender IDs).

## 2. Sharing a provider limit across dispatchers

Options:

- Central token bucket (for example in Redis) per provider account: precise, but one more hop per send.
- Local buckets: each of $N$ dispatchers gets a share of $1/N$; drift when $N$ changes.
- Token leases: dispatchers take batches of tokens; bounded over-use.

Allow overshoot only if the provider contract permits it. On `429`, reduce the send rate and respect the retry delay. Strict caps require coordinated admission.

## 3. Reserved shares

With limit $L$ and reservations $r_c$ for `critical`, $r_t$ for `transactional`: `bulk` may use at most $L - r_c - r_t$ unless the others are idle. Implement as hierarchical buckets: a parent bucket of $L$ and child buckets with guaranteed minimums and borrowing.

## 4. Cross-channel fallback

Declared per category: "OTP: push, then SMS after 30 s without push success" is a product decision and has cost. Never fall back from email to SMS for marketing: different consent.

## 5. Budget

SMS and international SMS costs are significant. Keep a per-tenant daily budget counter; when exhausted, `bulk` SMS is rejected at accept time. Watch for SMS pumping fraud (attackers triggering OTPs to premium numbers): per-destination-prefix rate limits and country allow-lists.
