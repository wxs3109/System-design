# Performance Case Studies and Design Checklist

These cases use illustrative numbers to connect SLOs, work amplification and measured bottlenecks. Replace the assumptions with observations for a real service.

## API Gateway: why did p99 rise despite low CPU?

### Gateway latency targets

At 20,000 requests/s, the gateway has a 30 ms p99 budget for authentication, rate limiting and routing. End-to-end p99 should stay below 500 ms. During a backend slowdown it reaches four seconds, even though gateway CPU is only 45% busy.

### Diagnose connection saturation

Traces show only 8 ms of gateway computation, but many requests wait for backend connections. At a steady 20,000 requests/s with a mean response time of 100 ms, mean concurrency is:

$$
20{,}000\times0.1=2{,}000
$$

At two seconds of mean latency, sustaining the same throughput would require 40,000 in-flight requests. Connections and memory can run out before CPU saturates, forcing even healthy routes to wait.

### Protect healthy routes

1. Propagate a 500 ms deadline. Cap backend calls at 400 ms or the remaining budget after reserving response time, whichever is smaller.
2. Isolate each backend with its own connection pool and concurrency limit so a slow route cannot consume every connection.
3. Reject requests with `503` when the queue is full or the expected wait leaves too little time to finish.
4. Retry only safe operations at one layer, within both the remaining deadline and a shared retry budget.
5. Skip optional enrichment on timeout. Never guess an authentication decision or a payment outcome.
6. Return `202` and a job ID for a durable export request. Release the API connection while the job runs.

### Fast rejection versus waiting

Fast rejection makes errors visible but protects unrelated routes. Unbounded waits can simply move failures to the client. Calibrate timeouts against each route's SLO and dependency latency distribution.

### Verify route isolation

- Delay one backend by two seconds and verify that unrelated routes still meet their p99 targets;
- Confirm that downstream work and connections are released as soon as possible after upstream cancellation;
- Compare the number of external requests and the number of internal attempts to check retry amplification;
- Measure gateway processing time, backend latency, pool wait, queue wait and rejection rate per route.

See [API Gateway: overload protection](../../06-case-design/01-common-basic-system/02-api-gateway/04-timeout-retry-and-fault-degradation.md#overload-protection-sequence).

## News Feed: fan-out on read versus fan-out on write

### Feed load and latency targets

Assume 200,000 home feed requests/s at peak and a 500 ms p99 target. The average reader follows 200 authors, but some follow tens of thousands. A popular author can have millions of followers.

### Fan-out on read

Read and merge author timelines when a viewer opens the feed. Posting is cheap, but read work grows with the number of accounts the viewer **follows**. Cache misses and a slow shard can dominate the tail.

Start here if follow lists are short or precomputed results would rarely be reused. Reconsider when cache-miss latency, scan volume or the slowest shard causes SLO violations.

### Fan-out on write

Write a feed entry asynchronously for each follower. Reads become predictable but writes, storage and freshness lag increase. Assume 100 million ordinary posts per day with 200 recipients each:

$$
10^8\times200=2\times10^{10}\text{ FeedItem/day}
$$

That averages about 230,000 logical writes/s before peak traffic. One high-follower account can cause a burst large enough to delay ordinary posts.

### Hybrid design

- Batch ordinary authors' entries by recipient shard and send them through a queue.
- Keep high-follower accounts on author timelines and merge those posts at read time.
- Fetch precomputed entries and selected timelines in parallel with bounded concurrency.
- Cache IDs for the first page rather than copying full posts into each viewer's cache.
- Replace unavailable candidates where allowed. Always check permissions and deletion state.

### Cost of maintaining two feed paths

Maintaining two paths requires a safe transition between them. Choose the threshold from work per post, queue freshness and read amplification, not follower count alone.

### Verify freshness and tail latency

- Compare p99 by cache outcome, author audience size and viewer follow count;
- Measure p95 and p99 time from post commit to feed visibility, not just queue depth;
- Simulate posts by popular authors to confirm that they will not crowd out all ordinary author tasks;
- Slow down one timeline shard and verify the deadline, number of returned items and degradation flag.

See [News Feed Evolution and Upgrade Signals](../../06-case-design/02-specific-application-system/03-news-feed/README.md#upgrade-threshold-example).

## Ticket booking: can a queue prevent overselling?

### Sale traffic and admission targets

At launch, 100,000 seat requests/s arrive but inventory can sustain only 15,000/s. Within two seconds, users should know whether they were admitted, tickets sold out or the system is busy. A successful hold expires after five minutes. No seat may be sold twice.

### Why an unbounded queue fails

That’s a net increase of 85,000 requests in the first second. Even if the spike subsequently ends, users at the back of the queue may wait until seats are sold out before receiving a failure. Queues do not create inventory or processing capacity and do not replace conditional writes on the same seat.

### Separate admission from seat reservation

1. Rate-limit duplicate submissions at the edge by account, device and event.
2. Admit only as much work as the inventory service can process within the wait budget.
3. Use a conditional write at the authoritative inventory shard to grant a hold. Queue position alone does not prevent overselling.
4. Return the hold ID and expiry. Process payment through an idempotent state machine.
5. Notify the customer after the hold commits. Advance the waitlist only when a seat becomes available again.
6. Set quotas by event and seating area so one sale cannot occupy every worker.

A waiting room grants a position, not a seat. Use jittered polling or push notifications so status checks do not create a second spike.

### Admission and fairness

Admission control rejects some legitimate users so admitted requests can finish on time. FIFO alone does not prevent one buyer from taking many positions. Bind a signed queue token to each admitted session, rate-limit joins and define expiry and reconnect behavior.

### Verify admission and inventory correctness

- Check that the queue stays bounded when arrivals exceed sustained throughput;
- Verify that only one concurrent request can hold a seat and that a status query resolves a lost response;
- Record rejections, estimated and actual waits, conditional write conflicts and fairness by event;
- Measure recovery and backlog drain time after the spike. Check that retries do not create a second peak.

See [Ticket Booking](../../06-case-design/02-specific-application-system/08-ticket-booking/01-ticket-booking-progressive-design-mainline.md#5-pressure-concurrent-buyers-on-the-same-seat).

## Video streaming: why QPS alone misses the bottleneck

Upload completion, metadata and playback authorization calls belong to the control plane. Sizing the media delivery path requires concurrent viewer counts, bitrate and egress cost, not just API QPS.

With one million simultaneous viewers at 5 Mbit/s each, aggregate media egress is approximately:

$$
10^6\times5\text{ Mbit/s}=5\text{ Tbit/s}
$$

Have clients fetch media segments from a CDN backed by object storage. Keep playback authorization at the gateway. Size and protect the origin for cold content and synchronized cache misses.

Measure time to first frame, rebuffering, bitrate changes and playback failures. Adaptive bitrate selection uses segment throughput and buffer occupancy to balance quality against stalls and bandwidth cost.

See [Video Streaming](../../06-case-design/02-specific-application-system/05-video-streaming/README.md#video-streaming-architecture).

## Performance design worksheet

Copy these prompts for a performance review:

```markdown
Scenarios and users:
End-to-end measurement boundaries:
SLO: Availability / P50 / P95 / P99 / Freshness
Average and peak arrival rates:
Request and response size distribution:
Read/write ratio and work per request:
Hotspots, large objects and large tenants:
Serial critical path and parallel fan-out:
Deadline and budget for each stage:
Limiting resource: CPU, IOPS, bandwidth, connections or memory:
Safe capacity per node and failure margin:
Queue ceiling and maximum acceptable wait:
Admission, rate limiting, fairness and degradation order:
Cache hit and miss behavior and origin protection:
Stress testing model, fault injection and upgrade signals:
```

## Performance design checklist

- Where do the metrics start and end, and are timeouts and errors counted?
- Which user action justifies the p95 and p99 targets?
- How do average and peak arrivals translate into internal operations?
- Does the single-machine benchmark use real TLS, object sizes, hotspots, and cache hit rates?
- Which resources become saturated first, and will adding application instances just overwhelm shared dependencies?
- What dominates p99 latency: queueing, computation, I/O, locks, garbage collection, pool waits or one shard?
- How wide is synchronous fan-out, and must every branch finish?
- Is the deadline propagated? Can callers cancel downstream work they no longer need?
- How long can the queue absorb a spike, and how quickly can it drain while serving new traffic?
- Which work gets rejected first, and how is capacity shared fairly across tenants?
- How much extra traffic comes from retries, hedging, reconnects and cache misses?
- Which SLOs still hold after a zone failure, during full cache invalidation or while a backfill runs?
- What measurements justify precomputation, sharding or asynchronous processing?
