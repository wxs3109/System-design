# Optional: Connection layer and reconnect storms

Gateway 250 breaks. 200,000 apps notice it within a few seconds, and all of them connect again. What does this mean for the others?

There are about 300 other gateways, so each gets about 670 more. We kept some room for this. But *connecting* is expensive: a secure connection, checking who you are, and reading the list of chats. Suppose the system can take 10,000 new connections per second. If 200,000 come in the first second, most of them wait too long, give up, **and try again**. So it gets worse, not better.

The help is in the app: wait a **random time** between 0 and 30 seconds before connecting. Then it is about 6,700 per second, and everything stays calm. If it fails, wait longer the next time.

## Updating the gateways

We want to install a new version on all 300 gateways. Each restart throws out 200,000 people. So take them one at a time: tell a gateway to take no new connections, and to send its people away slowly, for example over ten minutes. Then restart it.

This is also a good reason to keep gateways simple. The less they do, the less often they need a new version.

## Is the connection still there?

When a phone loses its network, nobody tells the server. The connection looks open. So the app sends a short sign every 30 seconds. After 60 seconds without a sign, the gateway closes it.

Why not every second? It would empty the battery. Why not every ten minutes? Between the phone and us, there are network boxes that close a silent connection after a few minutes.
