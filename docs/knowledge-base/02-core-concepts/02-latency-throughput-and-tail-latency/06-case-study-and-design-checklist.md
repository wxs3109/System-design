# Performance Case Studies and Design Checklist

These cases use illustrative numbers. In each one, find the resource that runs out before you choose a solution.

## API Gateway: why did p99 rise despite low CPU?

### What happened

A gateway forwards 20,000 requests/s to several backends. It shares one pool of 5,000 backend connections among them. A normal call takes 100 ms and holds one connection.

One day p99 rises from under 500 ms to four seconds on **every** route. The gateway's CPU is at 30%. Only one backend, the report service, has become slow. It receives 10% of the requests and now takes two seconds.

### Find the resource that ran out

Requests in progress equal arrival rate times average time:

| Backend | Requests/s | Average time | Connections needed |
|---|---:|---:|---:|
| Reports, before | 2,000 | 0.1 s | 200 |
| All others | 18,000 | 0.1 s | 1,800 |
| Reports, now | 2,000 | 2 s | 4,000 |

Before, the gateway needed 2,000 of its 5,000 connections. Now it needs $1{,}800+4{,}000=5{,}800$. The pool is empty, so requests to healthy backends wait for a connection that a report request is holding. CPU stays low because the gateway is waiting, not working.

### Protect healthy routes

1. **Give each backend its own limit.** Reports may use at most 500 connections. The other routes keep 4,500 and need 1,800, whatever happens to reports.
2. **Reject what does not fit.** At two seconds each, 500 connections can serve only 250 report requests/s. Return `503` for the others at once instead of letting them queue.
3. **Pass on the deadline.** If the whole request has 500 ms, a two-second report cannot succeed anyway. Cancel the call when its remaining time is used up, so that the connection is free again. Then even reports fail quickly instead of blocking each other.
4. **Limit retries.** Retry only operations that are safe to repeat, in one layer, within the remaining time.

The cost is honest failure: some report requests fail fast. In return, 90% of the traffic no longer notices.

To verify it, delay one backend by two seconds in a test. The other routes must still meet their p99 target. See [API Gateway: overload protection](../../06-case-design/01-common-basic-system/02-api-gateway/04-timeout-retry-and-fault-degradation.md#overload-protection-sequence).

## News Feed: fan-out on read versus fan-out on write

At peak, users open the feed 200,000 times per second and expect it within 500 ms at p99. Those users follow 200 authors on average. Users publish 100 million posts a day, and each post reaches 200 followers on average. Should the work happen when a user reads or when an author posts?

### Fan-out on read

Collect the latest posts of every followed author when the user opens the feed. Posting costs one write. Reading costs:

$$
200{,}000\times200=40\text{ million author lookups/s}
$$

Batching and caching reduce this, but each feed still waits for the slowest of many lookups. This is a good start when users follow few authors, or rarely come back to read.

### Fan-out on write

Add each new post to the stored feed of every follower. Reading becomes one lookup. Writing costs:

$$
10^8\times200=2\times10^{10}\text{ feed entries/day}\approx230{,}000\text{ writes/s on average}
$$

If the write peak is three times the average, that is about 700,000 writes/s, against 40 million lookups/s at the read peak. Even if a write costs several times as much as a lookup, this is less work, and it no longer happens while the user waits. In return, a new post appears with a short delay.

It breaks for famous authors. One post by an author with 10 million followers means 10 million writes. At 500,000 writes/s that takes 20 seconds, even if nothing else is written, and ordinary posts wait behind it.

### Hybrid design

- Ordinary authors: write to the followers' feeds in the background.
- Authors with very many followers: store the post once and add it when a follower reads.
- At read time, combine the stored feed with a few such authors, in parallel and with a limit.
- Check deletion and permissions at read time, on both paths.

The price is two paths to maintain and to keep consistent. Set the boundary by the work per post and the delay you can accept, not by a famous number of followers.

To verify it, let a famous author post under load. The feeds of ordinary authors must not be delayed, and p99 must hold when one shard is slow. See [News Feed Evolution and Upgrade Signals](../../06-case-design/02-specific-application-system/03-news-feed/README.md#upgrade-threshold-example).

## Ticket booking: can a queue prevent overselling?

### What happens at the start of the sale

100,000 requests arrive in each second. The inventory service can handle 15,000 per second. Users should know within two seconds whether they are admitted, too late or should try again. No seat may be sold twice.

Without a limit, the queue grows by 85,000 requests in the first second. The last of them waits almost six seconds, far longer than allowed, and may still get no seat. More waiting creates neither seats nor capacity.

### Two problems, two solutions

**Too many requests** is solved at the entrance. If handling and replying take 0.2 seconds, 1.8 seconds remain for waiting, so at most $15{,}000\times1.8=27{,}000$ requests may queue. Everyone else gets a place in a waiting room, or a clear "busy" or "sold out". Limit repeated requests from the same account as well.

**Two buyers for one seat** is solved in the database. The seat changes from free to held only if it is still free, in one atomic step:

- the first request succeeds and receives a hold for five minutes;
- the second one finds the seat taken and is refused.

A queue does not replace this check. Several workers take requests from it at the same time, and a request can be delivered twice. A place in the queue is not a seat.

### What the user must be able to trust

- The waiting room shows a position, not a promise.
- If the reply to a hold is lost, asking again shows the same hold, not a second one.
- When a hold expires, the seat becomes free for the next person.

To verify it, let many requests compete for one seat: exactly one may win. Send more requests than the capacity for a minute: the queue must stay within its limit. See [Ticket Booking](../../06-case-design/02-specific-application-system/08-ticket-booking/01-ticket-booking-progressive-design-mainline.md#5-pressure-concurrent-buyers-on-the-same-seat).

## Video streaming: why QPS alone misses the bottleneck

A video service reports a peak of only 20,000 API requests/s: sign-in, video details, permission to play. Its API servers are nearly idle. But one million people are watching, at 5 Mbit/s each:

$$
10^6\times5\text{ Mbit/s}=5\text{ Tbit/s}
$$

The limit is bandwidth. If each API server had a 10 Gbit/s network card, delivering the video would need 500 of them at full use, whatever the request rate is.

So separate the two paths. The API servers decide who may watch. The video itself comes from a CDN close to the viewers, backed by object storage. The storage serves only what the CDN does not have yet, so protect it from many simultaneous misses when a new video becomes popular.

Request latency does not describe this service either. Measure what a viewer notices: time to the first picture, how often playback stops, and how often the quality drops.

See [Video Streaming](../../06-case-design/02-specific-application-system/05-video-streaming/README.md#video-streaming-architecture).

## Performance design worksheet

Fill in these rows for your own design. The feed service from this topic serves as an example:

| Prompt | Feed example |
|---|---|
| User action and boundary | Open the first page, measured at the regional edge |
| Target | 99.95% succeed; p99 below 500 ms |
| Peak load | 28,000 requests/s, 80 KB each |
| Work per request | 20 posts, a few parallel reads |
| Critical path | Login, post IDs, posts, build page |
| Resource that runs out first | Requests per server: 3,000/s is safe |
| Spare capacity | 15 servers in three zones; ten are enough |
| Most waiting allowed | 25 ms in the feed service's queue, then reject |
| Dropped first under overload | Exports, then recommendations |
| When to redesign | p99 missed at peak, or one shard near its limit |

## Performance design checklist

Explain your design aloud and check that you can answer:

1. Where does the measurement start and end, and are timeouts counted?
2. Which steps are on the critical path, and must all branches finish?
3. Which resource runs out first, and what happens then?
4. How long may a request wait, and what is rejected first?
5. How much load do retries and cache misses add on a bad day?
6. Does the SLO still hold when a zone is lost or the cache is empty?
