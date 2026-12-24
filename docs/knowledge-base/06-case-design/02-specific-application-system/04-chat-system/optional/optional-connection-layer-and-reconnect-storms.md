# Optional: Connection layer and reconnect storms

Review [connection routing](../01-chat-system-the-main-line-of-progressive-design.md#5-pressure-1--real-time-delivery-long-lived-connections-and-routing), [connection failures](../01-chat-system-the-main-line-of-progressive-design.md#11-pressure-7--failures) before this exercise.

## 1. What limits connections per gateway

Per idle WebSocket: kernel socket buffers, TLS session state and per-connection application state — tens of KB in practice. 50 k connections × ~50 KB ≈ 2.5 GB, plus file descriptors and the CPU of heartbeats and TLS handshakes. The number is chosen for safe failure: losing one gateway drops 0.5 % of users, not 5 %. Higher densities are achievable with careful tuning, but every connection on a gateway reconnects at once when it fails.

## 2. Heartbeats

- Client → gateway ping every ~30 s keeps NAT mappings alive and detects dead connections.
- Gateway → registry and presence refresh in batches (one write per gateway per few seconds listing its devices), not one write per heartbeat.
- A connection with no heartbeat for ~2 intervals (60 s) is closed. If the gateway itself has failed, the device route and the presence entry expire by TTL, 90 s after the last good heartbeat. So presence is at most 90 s stale.

## 3. Reconnect storms

A gateway crash, a load-balancer failover or a mobile network outage makes many clients reconnect together.

| Mechanism | Effect |
|---|---|
| Exponential backoff with full jitter on the client | Spreads 50 k reconnects over ~10 s instead of one second |
| Connection admission rate limit per gateway | Protects TLS CPU; excess clients get a retry-after |
| Cheap SYNC (send one per-user `inbox_version`, get only the changed conversations) | Reconnect cost is proportional to what changed, not to the number of conversations |
| Server-initiated drain with spread reconnect hints | Deploys never cause a storm |

The README's "catch-up within 10 s" is the target of this combination: reconnect admitted within a few seconds, SYNC started immediately after.

## 4. Load balancing

An L4 load balancer spreads new connections across gateways (least connections). It does not route messages to devices — that is the registry's job. Sticky routing only matters for resuming a session on the same gateway, which this design does not need because state is in the log and cursors. See [Load balancers and reverse proxies](../../../../04-Infrastructure-Components/02-load-balancers-and-reverse-proxies/README.md).
