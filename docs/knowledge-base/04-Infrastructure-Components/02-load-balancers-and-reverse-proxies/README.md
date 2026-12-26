# Load Balancers and Reverse Proxies

A site for school timetables runs on one server. On the first day of school, one server is not enough, so the team starts four. But the browser knows only one address. Who decides which of the four gets a request?

A **load balancer**. All requests come to it, and it hands each one to a server. The browser never sees the four servers.

It brings three things. You can add servers when there is more to do. If one breaks, the others go on. And you can update the servers one after another, while the site stays open.

A program that takes requests in front of other servers and passes them on is called a **reverse proxy**. A load balancer that reads HTTP is one.

## L4 and L7

How much of the request does it look at? There are two kinds:

| | **L4** | **L7** |
|---|---|---|
| Sees | IP address and port, but not the content | The whole HTTP request: host, path, headers |
| Can do | "This connection goes to server 3" | "`/api` goes to these servers, `/images` to those" |
| Good for | Things that are not HTTP, such as a database or a game | Websites and APIs |

The names come from the layers of the network: TCP and UDP are on layer 4, and HTTP is on layer 7.

For a website, take L7. To read the request, it must open the encryption (TLS). So it holds the certificate, and there is only one place where you must renew it. The way from it to the servers can be encrypted again.

And if the load balancer itself breaks? A cloud provider runs it on several machines, so you do not see this. If you run your own, you need at least two.

### Do not keep things in one server

Ana signs in, and server 2 remembers it in its own memory. Her next request goes to server 4, and server 4 does not know her.

You can tell the load balancer to send Ana always to server 2. This is called a **sticky session**. But when server 2 restarts, Ana is signed out. It is better to keep the sign-in [where all servers can read it](../../02-core-concepts/04-stateless-and-stateful-service/02-stateless-scaling-and-session-external.md). Then every server can take every request.

## Backend selection

Which server gets the next request? The simplest rule is **round robin**: 1, 2, 3, 4, and again 1.

This is fair if all requests are alike. But on our site, most requests take 20 ms, and "print the timetable of the whole school" takes 2 seconds, a hundred times as long. Server 2 happens to get three of these. It is now busy for seconds, but round robin still gives it every fourth request.

A better rule is **fewest requests in progress**:

| Server | In progress now | Round robin says | Fewest in progress says |
|---|---:|---|---|
| 1 | 2 | | |
| 2 | 9 | **Next** | |
| 3 | 3 | | |
| 4 | 1 | | **Next** |

A slow server collects open requests, so it automatically gets less work.

Two more rules you will meet. With **weights**, a server of double size gets double the share. A new version can get 5% this way. And with a **hash** of the user ID, the same user comes to the same server as long as the servers do not change. This helps if that server has the user's data in its memory.

For a design interview, "round robin, or fewest in progress if the requests are very different" is a good answer.

## Health checks and connection draining

Server 3 crashes. How does the load balancer know? It asks every server again and again: `GET /health`. If the answer is bad several times in a row, the server gets no more requests. When it is well again, it comes back.

How many times? With a question every 5 seconds:

| Remove after | What happens |
|---|---|
| 1 bad answer | One short pause is enough, and a healthy server is out. The other three get its work |
| **3 bad answers** | A broken server still gets requests for about 15 seconds |
| 20 bad answers | A broken server gets requests for more than a minute and a half |

Two or three is usual.

What should `/health` test? "I am running and can take requests." Do not let it also ask the weather service. If the weather service is down, all four servers would say "I am ill", and the whole site would be gone, just because of the weather.

### Updating without lost requests

To update server 1, do not simply stop it. Some requests are still running there. So:

1. Server 1 says "give me nothing new".
2. The load balancer sends new requests to the others. The old ones finish. This is called **draining**.
3. After 30 seconds, at the latest, server 1 stops and gets the new version.
4. When `/health` is good, it comes back. Then server 2 is next.

A chat connection can stay open for hours, so it will not finish in 30 seconds. The server closes it, and the app must [connect again by itself](../../02-core-concepts/04-stateless-and-stateful-service/03-long-connection-sticky-routing-and-connection-draining.md).
