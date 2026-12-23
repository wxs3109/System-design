# Optional: frontier internals and politeness scheduling

Read after the [main line](../01-web-crawler-the-main-line-of-progressive-design.md).

## 1. Sizing back queues

Keep one logical queue per host, but load only active hosts into memory. Size the active set from measured fetch time, host delays and the target concurrency. When too few hosts are eligible, adding fetch threads alone will not help.

## 2. Next-allowed time

After a fetch finishes, wait for the longest applicable delay:

- The one-second minimum and any stricter host policy.
- The adaptive delay, $k$ times the last response time.
- Local error backoff and any remaining server-requested retry delay.

For $k=10$ and a two-second fetch, the adaptive delay is 20 seconds **after completion**. Consecutive starts are at least 22 seconds apart.

## 3. Priority selection

Weighted random choice among front queues (for example weights 16, 8, 4, 2, 1) avoids starving low priorities entirely, unlike strict priority.

## 4. Registered domain vs host vs IP

- Host: easiest; but `a1.cdn.example` … `a999.cdn.example` can hammer one server.
- Registered domain (public suffix list): groups subdomains; may be too strict for huge platforms with independent subdomains.
- IP: true server load, but CDNs map many sites to few IPs.

A common compromise: partition by registered domain, apply per-host and per-IP limits inside.

## 5. Rebalancing

Moving a domain between shards must move its in-memory state or start conservatively. Use consistent hashing with virtual nodes; on move, the new owner reads the checkpointed host record before fetching.
