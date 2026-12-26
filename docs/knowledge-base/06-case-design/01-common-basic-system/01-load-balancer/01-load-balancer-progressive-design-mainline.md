# Load Balancer: progressive design

## Which server gets the next request?

The simplest way is to **take turns**: 1, 2, 3, … 40, and again 1. Each server gets 1,000 requests per second. It needs only a counter, and it works well, as long as all requests are about the same and all servers are equally fast.

Now server 7 has a problem with its disk. Each request takes 2 seconds there, not 50 ms. With taking turns, it still gets 1,000 new ones per second. After one second, 1,000 are waiting there. After two seconds, 2,000. All these customers wait.

So the load balancer counts for each server **how many requests are open**. The next one goes to a server with few open requests. A slow server finishes less, so it has more open ones, and gets fewer new ones. Nobody has to tell the load balancer that server 7 is slow.

Looking at all 40 counters each time is not needed. Pick **two servers by chance**, and take the one with fewer open requests. This is nearly as good, and it has another advantage: if we have several load balancers, they do not all run to the same server.

There is a trap. A server that is broken in a certain way answers "error" after 1 ms. So it always has few open requests, and gets more and more. So we need one more thing: finding out who is broken.

## Is this server alive?

The load balancer asks each server every 2 seconds: "Are you well?" This is a **health check**. If the answer does not come three times in a row, the server gets no new requests. So it takes about 6 seconds.

Why not after the first time? One lost answer happens every day. The server would go out and in all the time.

And in these 6 seconds? The real requests show it earlier. If five requests in a row fail at server 7, leave it out for 30 seconds, and then try again with a few.

**Be careful if all of them look sick.** The shop's database is slow, and the health check asks the database, too. Then all 40 servers say "not well" at the same moment. If we take all of them out, the shop is completely dead. So there is a rule: if more than half of the servers look sick, the problem is probably somewhere else. Then go on sending to all.

**Installing a new version.** Server 7 must restart. If we just stop it, 50 customers get an error. So:

1. The load balancer sends no *new* requests to server 7.
2. It waits until the open ones are finished, at most 30 seconds.
3. Now server 7 restarts with the new version.
4. When it says "I am well", it gets requests again. Then server 8 is next.

## Who stands in front of the load balancer?

Now everything goes through one machine. If it breaks, the shop is gone. So we need several of them. But who gives the requests to *them*?

One load balancer can do about 30,000 requests per second. We need two for the work. One may break, so we take **three**.

The customers find them through **DNS**, the telephone book of the internet: `shop.com` has three addresses. But when one of the three breaks, some browsers remember its address for minutes.

So behind each address there is not one fixed machine. The network can move an address to another machine within some seconds. The three machines watch each other, and if one is silent, another one takes its address as well.

What do they have to share? Almost nothing. Each one counts its own open requests and makes its own health checks. Only the **list of the 40 servers** must be the same. It comes from a small central place. If this place is down, each load balancer goes on with the last list that it has. It must never say: "I got no list, so there are no servers."

### Say it in two minutes

> "I give each request to the better one of two random servers, the one with fewer open requests. So slow servers get less by themselves.
>
> Health checks find dead servers in about six seconds, and failing requests show them even earlier. If more than half look sick, I do not trust the check. For a new version, a server first finishes its open requests.
>
> There are three load balancers, and two would be enough for the work. If one breaks, another one takes its address. They share only the list of servers, and they keep the last one if the central place is down."
