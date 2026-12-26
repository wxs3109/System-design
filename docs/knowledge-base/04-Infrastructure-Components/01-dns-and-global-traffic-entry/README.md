# DNS and Global Traffic Entry

A travel site runs in Dublin. On a Tuesday at 10:00, the team moves it to new servers with a new address. They change one record, open the site, and see the new version. At 10:30, some customers still land on the old servers.

Nobody made a mistake. To see why, look at how a browser finds a server.

## From a name to an address

A browser cannot connect to `trips.example`. It needs a number, an IP address such as `203.0.113.10`. **DNS** is the phone book that turns the name into the address:

```mermaid
flowchart TD
  B[Browser] -.->|1. Where is trips.example?| R[DNS server of the internet provider]
  R -.->|2. Asks, if it does not know| A[DNS server of trips.example]
  B -->|3. Connects to the address| S[Servers in Dublin]
```

DNS only gives the address. The request itself does not go through it. So DNS cannot see whether the server is slow, and it cannot send a single request somewhere else.

### Why a change takes time

Asking every time would be slow, so everybody on the way remembers the answer. How long? The answer carries a number of seconds, the **TTL**. Here it is 3,600, one hour.

| Time | What happens |
|---|---|
| 9:50 | A provider in Spain asks and remembers the *old* address for one hour |
| 10:00 | The team changes the record |
| 10:30 | A customer in Spain asks. The provider still gives the old address |
| 10:50 | The hour is over. The provider asks again and gets the new address |

So make the TTL small *before* you change something. On Monday, set it to 60 seconds. On Tuesday, change the address. Most customers follow after about a minute. When all is well, set it back to an hour.

Why not always 60 seconds? A busy provider then asks 60 times as often, and if your DNS server is down for ten minutes, nearly all customers lose you. With one hour, most of them do not notice.

And even after the TTL, some stay behind. An open connection does not move, and some programs remember an address for too long. So **keep the old servers running** until nobody comes any more.

## Global routing capabilities

The site now has a second location in Virginia. Which customer goes where? DNS can give different answers to different people:

| Rule | Example |
|---|---|
| **By place** | Customers in Europe get Dublin |
| **By speed** | Everybody gets the location with the shortest way |
| **By share** | 5% get the new location, to test it |
| **By health** | Everybody gets Dublin. If it is down, they get Virginia |

DNS decides once for each question, and many people may share the answer. So 5% of the *answers* go to the new location, and that may be 4% or 8% of the requests.

There is another way, without different answers. Both locations announce the *same* address, and the network brings each customer to one that is near. This is called **anycast**. Many CDNs work like this. If a location fails, it stops announcing the address, and new connections go to the next one. Nobody needs to wait for a TTL.

### How long does a switch take?

Dublin goes down. A health check asks Dublin "are you well?" every 30 seconds and gives up after three bad answers. The TTL is 60 seconds.

| Step | Time |
|---|---:|
| Notice the failure: 3 × 30 s | 90 s |
| Old answers run out | up to 60 s |
| **Most customers are in Virginia** | **about 2.5 minutes** |

If you need it much faster, DNS is the wrong tool.

One more thing. DNS can send the customers to Virginia, but it does not bring their bookings there. If Virginia has no copy of the data, it opens an empty shop. That part is [replication and failover](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md).
