# Commonly used orders of magnitude and unit conversions

## Decimal and binary units

Storage vendors and networks often use decimal units, and operating systems and memory contexts often use binary units. Just choose one set and explain it when making an estimate.

| Decimal unit | Bytes | Binary unit | Bytes |
|---|---:|---|---:|
| KB | $10^3$ | KiB | $2^{10}=1,024$ |
| MB | $10^6$ | MiB | $2^{20}\approx1.05\times10^6$ |
| GB | $10^9$ | GiB | $2^{30}\approx1.07\times10^9$ |
| TB | $10^{12}$ | TiB | $2^{40}\approx1.10\times10^{12}$ |
| PB | $10^{15}$ | PiB | $2^{50}\approx1.13\times10^{15}$ |

Note: Network speed is usually expressed in bit/s, and data size is usually expressed in bytes.

$$1\text{ byte}=8\text{ bits}$$

So $1\text{ GB/s}\approx8\text{ Gbit/s}$, not counting protocol overhead.

## Time conversions

| Time | Duration | Approximate interview value |
|---|---:|---:|
| 1 minute | 60 seconds | 60 seconds |
| 1 hour | 3,600 seconds | $3.6\times10^3$ seconds |
| 1 day | 86,400 seconds | $10^5$ seconds |
| 1 month | ~2.59 million seconds (30 days) | $2.5$–$3\times10^6$ seconds |
| 1 year | 31.536 million seconds (365 days) | $3\times10^7$ seconds |

For a quick estimate, divide a daily count by $10^5$ to get the average rate per second. Multiply average requests or bytes per second by $10^5$ to estimate a daily total. Use 86,400 when the difference could change a decision.

For example, 100 million requests per day:

$$\frac{10^8}{10^5}=10^3\text{ QPS}$$

The true average is about $1,157$ QPS; the interview estimate of $1,000$ QPS is sufficient to determine the order of magnitude.

## Common prefixes and mental arithmetic

| Quantity | Power of ten | Decimal digits |
|---|---:|---:|
| Thousand | $10^3$ | 1,000 |
| Million | $10^6$ | 1,000,000 |
| Billion | $10^9$ | 1,000,000,000 |
| Trillion | $10^{12}$ | 1,000,000,000,000 |

For example, 250 million records of 4 KB each occupy 1 TB:

$$2.5\times10^8\times4\times10^3 = 10^{12}$$

Multiply the leading numbers first, then combine the exponents. Estimates to one or two significant figures are usually sufficient.

## Latency ranges for estimation

Latency is highly dependent on hardware, load, data size and the percentile being measured. The following are just orders of magnitude common in modern data centers, not SLAs:

| Operation | Illustrative range | Estimation shortcut |
|---|---|---:|
| L1/L2 CPU cache | Sub-nanosecond to several nanoseconds | $1$–$10$ ns |
| Memory access | Tens to more than a hundred ns | $100$ ns |
| NVMe SSD Random Read | Tens to hundreds $\mu\text{s}$ | $100\ \mu\text{s}$ |
| Same-region network RTT | Hundreds $\mu\text{s}$ to several ms | $1$ ms |
| HDD seek | A few ms to a dozen ms | $10$ ms |
| Cross-continental RTT | About 50–200+ ms | $100$–$200$ ms |

A query is not equivalent to a device read. It may include queuing, networking, parsing, locking, caching, logging, copying, and returning data. These numbers are used in interviews to compare orders of magnitude: memory is much faster than disk, and cross-continental calls cannot meet single-digit millisecond latencies.

## There is no universal constant for throughput

There is no single requests-per-second figure for a server. Static health checks, JSON aggregations, image processing, and complex SQL can vary by orders of magnitude on the same machine.

To measure capacity:

- Use representative requests and payloads;
- Measure CPU, memory, I/O, connections and P99;
- Find sustainable throughput that meets the service level objective;
- Test node failures and traffic bursts;
- Leave headroom for releases, rebalancing, and traffic growth.

Interview practice: State a conservative assumption, such as $1,000$ QPS per instance, and then explain how the number of instances would change if a load test yields $500$ or $5,000$ QPS.

## Little's Law

In a steady-state system:

$$L=\lambda W$$

$L$ is the average number of concurrent requests in the system, $\lambda$ is the arrival rate, and $W$ is the mean time in the system, including queueing. If the traffic is $10,000$ QPS, the average response time is $0.2$ seconds:

$$L=10,000\times0.2=2,000$$

This is the mean number of requests in flight, not a count of workers or open connections. To estimate connections, use connection arrivals per second and mean connection lifetime instead.

## Unit and scale checks

- Did I convert bytes to bits where necessary?
- Did I distinguish a rough day from exactly 86,400 seconds?
- Which overheads did I include in the record size?
- Is this an average rate or a peak rate?
- Which operation and latency percentile did I measure?
- Would another significant digit change the decision?
