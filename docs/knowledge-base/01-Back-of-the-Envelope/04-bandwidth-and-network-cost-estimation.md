# Bandwidth and network cost estimation

## Basic formula

$$\text{Bandwidth} = \text{Requests per Second}\times\text{Average Bytes per Request}$$

Estimate separately:

- Client uploads (ingress);
- Responses to clients (egress);
- East-west traffic between services;
- Database replication and shard migration;
- Cross-AZ, cross-region and CDN origin traffic.

## Bytes per second and bits per second

If the system sends 500 MB per second:

$$500\text{ MB/s}\times8=4,000\text{ Mbit/s}=4\text{ Gbit/s}$$

Just multiply by 8 during the interview. Real-world links also consider protocol overhead such as TCP/TLS/HTTP, retransmissions, packet sizes, and bidirectional traffic, so payload throughput will not equal the nominal link capacity.

## Common API example

Assume a peak read of 100,000 QPS and an average response payload of 20 KB:

$$10^5\times2\times10^4=2\times10^9\text{ B/s}=2\text{ GB/s}$$

Outbound payload traffic is about 16 Gbit/s. If compressed to an average of 8 KB, this drops to approximately 6.4 Gbit/s. In reality, response size distribution and compression ratio need to be measured, and large responses may dominate tail latency and memory usage.

## Media streaming example

For streaming, use bitrate directly. If 1 million users watch video at an average of 4 Mbit/s simultaneously:

$$10^6\times4\text{ Mbit/s}=4\text{ Tbit/s}$$

This illustrates the need for global edge distribution. If the CDN byte hit ratio is 95%, the estimated origin payload throughput is approximately:

$$4\text{ Tbit/s}\times(1-0.95)=200\text{ Gbit/s}$$

This assumes each missed byte is fetched once. Range requests, prefetching, invalidations and bitrate changes can alter actual origin traffic.

## CDN hit ratios

- **Request hit ratio:** fraction of requests served entirely at the edge.
- **Byte hit ratio:** fraction of delivered bytes served from edge cache.

Frequent hits on small objects can hide misses on large videos. Estimate origin requests from request hits, but use byte hits for bandwidth and transfer costs.

$$\text{Origin egress}\approx\text{User egress}\times(1-\text{Byte hit ratio})$$

## Internal traffic amplification

One client write can generate traffic for several operations:

- Sending data to replica nodes;
- Logging, indexing and event streaming;
- Replication across availability zones;
- Data verification and background processing.

Define network amplification as internal bytes transferred per external payload byte:

$$\text{Internal Traffic}=\text{External Payload}\times\text{Amplification Factor}$$

During the interview you can tentatively set $3\times$ or $5\times$ and list the sources; realistic values come from network telemetry and architectural topology measurements.

## Distance and minimum latency

The propagation speed of light in optical fiber is about $2\times10^8$ m/s, which is a one-way theoretical speed of about 200 km/ms; the actual path is not a straight line and also passes through routing and equipment. So cross-continental RTT is typically tens to hundreds of milliseconds.

This means:

- Cross-continental synchronous calls cannot meet single-digit millisecond response;
- Multiple serial cross-regional round trips will accumulate delays;
- Global systems should consider nearby reads, data placement and asynchronous replication.

For interviews, a same-region round-trip time (RTT) of $\sim1$ ms and a cross-continent RTT of $\sim100$–$200$ ms can be used as orders of magnitude. In reality, P50/P95/P99 should be measured between the actual client and service regions.

## Bandwidth charges

Cloud network prices vary by provider, region, direction, contract, and CDN tier and should not be tied to a permanent price per gigabyte. Realistic cost models distinguish at least:

- Internet egress;
- Cross-region and cross-AZ traffic;
- CDN request and byte charges;
- Dedicated line, load balancing and NAT processing fees;
- Free quota or tiered prices.

If the question in the interview focuses on cost, you can state an example unit price of $c$ USD/GB:

$$\text{Monthly Cost}=\text{Monthly Egress in GB}\times c$$

The key is to identify where egress or cross-region replication may become a major cost, rather than guessing at current vendor pricing.

## Link capacity and headroom

Real-world networks must leave room for bursts, retransmissions, node failures, and traffic migration. Long-term utilization goals depend on the speed of expansion and failure models. During the interview, you can assume that only 50%–70% of nominal capacity is being used and make this clear.

For example, if the payload needs 40 Gbit/s and can use 60% of nominal capacity after allowing for overhead and headroom:

$$\frac{40}{0.6}\approx67\text{ Gbit/s provisioned}$$

Check remaining path capacity after losing a network interface, switch or availability zone.

## Checklist

- [ ] Did I convert between bits and bytes correctly?
- [ ] Are ingress, egress and internal traffic separated?
- [ ] Did I check large objects as well as the mean size?
- [ ] Are peak concurrency and media bit rates included?
- [ ] Did I use the CDN byte hit ratio for bandwidth?
- [ ] Did I include replication, replay, migration and repair traffic?
- [ ] Do cross-region delays and costs impact the architecture?
