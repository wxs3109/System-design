# Too much traffic, on purpose

Somebody does not like the dating app. He has 80,000 hacked cameras and routers, and all of them send traffic to it at the same moment. This is a **DDoS attack**. The aim is not to steal, but that nobody else gets through.

## Stop it far away

Our line to the internet can carry 10 Gbit per second. The attack has 300. So the line is full, and it does not matter how clever our servers are. **You cannot stop it at home.** It has to be stopped before the line.

So all traffic first goes to a large network that has much more room, for example a [CDN](../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md). It takes the 300 Gbit, spread over hundreds of places, throws away what is clearly rubbish, and sends us the rest.

There are two kinds, and they need different answers:

| | Much data | Expensive questions |
|---|---|---|
| Example | 300 Gbit of senseless packets | 2,000 times per second: "search all profiles for `a`" |
| What gets full | The line | The database |
| What helps | The large network | A limit, a cache, and a search that ends after 1 second |

The second kind looks harmless on the chart: only 2,000 requests. But one of them costs as much as a thousand normal ones. So look for the expensive places yourself, before somebody else does it: large searches, reports, pages with "show 10,000 lines".

Between them stands a **WAF** (web application firewall). It looks into the requests and refuses what looks like a known attack, for example a piece of SQL in a name field. It is a good extra. But it does not repair a mistake in your program.

## The back door

The attacker finds the real address of our server in an old e-mail. Now he sends everything directly there, *around* the large network. All the protection is useless.

So our server may accept connections only **from this network**. All others get no answer at all. It is best if the server has no public address: then *it* opens the connection to the network, and nobody can come from outside.

And look at what else is reachable: the old test system, the mail server, the API for the mobile app. An attacker takes the door that is open.

**What if they are real people?** A famous actor is on television and tells everybody about the app. This looks like an attack: thirty times as many requests, from everywhere. But you want these people! So do not block them. Show them simple pages from the cache, and if this is not enough, a [waiting room](../../06-case-design/02-specific-application-system/08-ticket-booking/01-ticket-booking-progressive-design-mainline.md#ten-million-people-at-once).
