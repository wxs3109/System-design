# Complete estimation exercise

Use decimal bytes and approximate a day as $10^5$ seconds for request rates. These are practice inputs, not production measurements.

## Estimation sequence

1. State assumptions about users, operations and payloads.
2. Calculate average and peak requests per second.
3. Estimate daily growth and retained storage.
4. Calculate network bandwidth.
5. Size the hot working set, service tier or partitions.
6. Explain which result changes the architecture.
7. Name the measurements that would test your assumptions.

Skip calculations that cannot affect a design decision.

---

## News Feed

### Interview assumptions

- 100 million DAU;
- Each user publishes two posts per day on average;
- Each person refreshes the feed 20 times per day;
- 20 items returned each time, 1 KB of feed metadata per item;
- Peak is 3 times the average;
- Average of 200 recipients per post.

### Request volume

Write:

$$\frac{10^8\times2}{10^5}=2,000\text{ writes/s average}$$

The peak is about 6,000 writes/s.

Feed reads:

$$\frac{10^8\times20}{10^5}=20,000\text{ reads/s average}$$

The peak is approximately 60,000 reads/s.

### Fan-out workload

With fan-out on write for every post:

$$2,000\times200=400,000\text{ timeline insertions/s average}$$

At the same peak factor, workers must sustain about 1.2 million timeline inserts/s. This is two orders of magnitude larger than the original posting rate, indicating that the fan-out strategy is a core design issue.

### Response bandwidth

Each read is about:

$$20\times1\text{ KB}=20\text{ KB}$$

Peak payload outbound:

$$60,000\times20\text{ KB}=1.2\text{ GB/s}\approx9.6\text{ Gbit/s}$$

Images and videos should not be transmitted through this metadata API, but should go through object storage and CDN.

### Design implications

- Cache frequently read timelines if repeated reads justify it.
- Queue fan-out work to keep posting latency independent of follower count.
- Merge posts from very popular authors at read time to limit write amplification.
- Store timeline references separately from the original posts.

### Reality Calibration

Measure follower counts weighted by posting frequency. Distinguish refreshes from origin reads. Check serialized page size, ranking latency, cache hits and queue backlog.

---

## YouTube-like video system

### Interview assumptions

- 100 million DAU;
- 30 minutes of viewing per person per day;
- Average playback bit rate 4 Mbit/s;
- Peak concurrent viewers: 5 million;
- 1 million videos uploaded every day;
- Original files average 100 MB;
- Derived renditions alone add 1.5 times the original file size;
- CDN byte hit rate 95%.

### Playback bandwidth

Peak bandwidth to viewers:

$$5\times10^6\times4\text{ Mbit/s}=20\text{ Tbit/s}$$

Estimated origin bandwidth:

$$20\text{ Tbit/s}\times5\%=1\text{ Tbit/s}$$

Even with a 95% byte hit ratio, the origin must supply about 1 Tbit/s. Consider a shared cache between edge locations and the origin.

### Upload and storage

Original file:

$$10^6\times100\text{ MB}=100\text{ TB/day}$$

Original plus derived renditions:

$$100\times(1+1.5)=250\text{ TB/day}$$

One year’s logical capacity is approximately:

$$250\times365\approx91\text{ PB}$$

Replication, erasure coding, thumbnails, and margins are not included yet.

### Design implications

- Separate media bytes from metadata;
- Clients upload directly to object storage;
- Transcoding via queues and asynchronous workers;
- Serve playback through a CDN;
- Storage cost and network egress are first-class constraints.

### Reality Calibration

Measure bitrate by device and region, upload size percentiles and the total size of derived renditions. Track request and byte hit ratios separately. Use regional concurrency curves rather than daily users to estimate peak viewers.

---

## Google Maps-like map system

### Interview assumptions

- 50 million DAU;
- 20 map interactions per person per day;
- Fetch an average of 10 map tiles per interaction;
- Average 50 KB per compressed tile;
- Peak is 4 times the average;
- CDN byte hit rate 98%;
- 10% of users request route planning once a day.

### Tile requests

$$\frac{5\times10^7\times20\times10}{10^5}=100,000\text{ tile requests/s average}$$

Peak is around 400,000 requests/s.

Peak payload delivered to clients:

$$4\times10^5\times50\text{ KB}=20\text{ GB/s}=160\text{ Gbit/s}$$

Estimated origin bandwidth:

$$160\times2\%=3.2\text{ Gbit/s}$$

### Route planning requests

$$\frac{5\times10^7\times10\%}{10^5}=50\text{ QPS average}$$

This is the external request rate, not the number of graph queries. Check whether navigation also requires rerouting or multiple candidate routes.

### Design implications

- Serve cacheable map tiles from edge locations.
- Benchmark CPU and memory per route before sizing the routing service.
- Set a freshness target for streamed traffic updates.
- Partition geographic data with urban hotspots in mind.

### Reality Calibration

Measure tile fetches after client caching, zooming and dragging. Compare vector and raster tiles. Benchmark routes over realistic graph sizes and distances, including rush-hour demand.

---

## Object storage

### Interview assumptions

- 1 billion objects written every day;
- Average object size of 1 MB;
- Approximately 1 KB metadata per object;
- The number of reads is 10 times that of writes;
- Peak is 3 times the average;
- Data retention for 5 years;
- Assume a total storage factor of $1.5\times$ including redundancy.

### Request volume

Write:

$$\frac{10^9}{10^5}=10,000\text{ writes/s average}$$

The peak is about 30,000 writes/s. Read peak is approximately 300,000 reads/s.

### Data capacity

Daily object data:

$$10^9\times1\text{ MB}=1\text{ PB/day}$$

Five years of logical data:

$$1\text{ PB/day}\times365\times5=1.825\text{ EB}$$

With a total storage factor of $1.5\times$, allow about 2.74 EB before headroom and derived data.

Daily metadata growth:

$$10^9\times1\text{ KB}=1\text{ TB/day}$$

Metadata is much smaller than object data, but it is subject to high-frequency enumeration, listing, and consistency requirements and needs to be designed independently.

### Network throughput

Average write payload:

$$10,000\times1\text{ MB}=10\text{ GB/s}=80\text{ Gbit/s}$$

With 1 MB per read, peak outbound payload traffic is:

$$300,000\times1\text{ MB}=300\text{ GB/s}=2.4\text{ Tbit/s}$$

### Design implications

- Separate object bytes from metadata;
- Both require large-scale sharding;
- Data durability relies on verification, replication or erasure coding and continuous repair;
- Support multipart uploads and range reads for large objects;
- Capacity, network, request rate and repair speed must be planned simultaneously.

### Reality Calibration

An average of 1 MB masks a large number of small objects and a small number of very large objects; estimate request rate, capacity and IOPS by size bucket. Measure the ratio of LIST to GET/PUT requests, storage tier distribution, delete rate, cross-region replication, and rebuild bandwidth after node or failure domain loss.

---

## Sensitivity analysis

Vary one or two uncertain inputs and recalculate the bottleneck:

- Peak factor changed from 3 to 10;
- Cache hit rate dropped from 99% to 90%;
- The average object size changes from 1 MB to 100 KB, but the number of objects increases by 10 times;
- CDN byte hit rate changed from 95% to 90%;
- A load test shows half the assumed throughput per instance.

If a two-fold change in input requires a complete redesign, the design may be too fragile. Sensitivity analysis can also indicate which metrics are most worth measuring in production.

## Interview closing template

> For the feed, I assumed three times average traffic at peak. About 6,000 posts/s could produce 1.2 million timeline inserts/s. I would measure follower counts and posting rates together before choosing where to switch from precomputed entries to read-time merging.
