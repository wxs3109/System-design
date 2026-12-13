# Optional: frontier internals and politeness scheduling

Read after the [main line](../01-web-crawler-the-main-line-of-progressive-design.md).

## 1. Sizing back queues

Keep the number of back queues on a shard at a small multiple of fetch threads (Mercator suggested about three per thread) so that every thread usually finds a ready host. Hosts not active stay on disk; when a back queue empties, the shard loads the next host from the front layer.

## 2. Next-allowed time

```text
next_allowed(host) = finish_time + max(crawl_delay(host), k × response_time, retry_after)
```

With $k \approx 10$, a host that takes 2 s to respond is visited at most every 20 s. Errors multiply the delay with backoff and cap.

## 3. Priority selection

Weighted random choice among front queues (for example weights 16, 8, 4, 2, 1) avoids starving low priorities entirely, unlike strict priority.

## 4. Registered domain vs host vs IP

- Host: easiest; but `a1.cdn.example` … `a999.cdn.example` can hammer one server.
- Registered domain (public suffix list): groups subdomains; may be too strict for huge platforms with independent subdomains.
- IP: true server load, but CDNs map many sites to few IPs.

A common compromise: partition by registered domain, apply per-host and per-IP limits inside.

## 5. Rebalancing

Moving a domain between shards must move its in-memory state or start conservatively. Use consistent hashing with virtual nodes; on move, the new owner reads the checkpointed host record before fetching.
