# Storage capacity estimate

## Basic model

$$\text{Raw Storage}=\text{Records per Day}\times\text{Bytes per Record}\times\text{Retention Days}$$

For uncompressed records, count the first copy of data and indexes once. Include additional copies of both under replicas:

$$\text{Physical Storage}=\text{Raw Data}+\text{Indexes}+\text{Replicas}+\text{Metadata}+\text{Headroom}$$

Don’t equate “user uploads 1 PB” directly with “buy 1 PB disk.”

## Estimate a single record

Split the fields first, not necessarily byte by byte:

| Fields | Interview Estimates | Realistic Considerations |
|---|---:|---|
| 64-bit ID | 8 B | Encoding, nullable, and alignment may add overhead |
| Timestamp | 8 B | Precision and database type differ |
| Status/Enumeration | 1–4 B | Row formats may be stored in larger units |
| Short strings | Average actual length | Also includes length, encoding and row overhead |
| UUID text | Around 36 Bytes | Binary storage typically 16 Bytes |
| JSON | By typical payload | Field names, compression and parsing formats have a great impact |

For a first estimate, try 0.5, 1 or 2 KB per metadata record. Identify the fields that dominate size. Measure the mean, P95 and maximum from representative samples: large objects can dominate memory and network usage.

## Metadata example

Assume that 100 million records are added every day, each approximately 1 KB, and retained for 5 years:

$$10^8\times10^3=10^{11}\text{ B/day}=100\text{ GB/day}$$

$$100\text{ GB/day}\times365\times5\approx182.5\text{ TB}$$

Round to 180 TB. Assume indexes add 50%, data and indexes have three copies in total, and we provision 30% extra capacity above expected usage:

$$180\text{ TB}\times1.5\times3\times1.3=1,053\text{ TB}\approx1.05\text{ PB}$$

To keep 30% of provisioned space free instead, divide expected usage by 0.7 rather than multiplying by 1.3.

## Large object example

Assume that 1 million videos are uploaded every day and the average original file is 100 MB:

$$10^6\times100\text{ MB}=100\text{ TB/day}$$

Video systems often store several encodings, resolutions, thumbnails and subtitles. Define the derived ratio as derived bytes divided by source bytes:

$$\text{Stored Media}=\text{Source Bytes}\times(1+\text{Derived Ratio})$$

If the derivatives add up to 1.5 times the size of the original file, the total volume is 2.5 times the size of the source file, or 250 TB/day. This ratio must be measured based on the encoding ladder and retention strategy and cannot be treated as a universal constant.

## Index space

Index size depends on keys, row locators, compression, cardinality and structure. Without measurements, try 20%–50% of raw bytes for simple metadata indexes. Search indexes may exceed the original data. Vary the ratio to see whether it changes your conclusion. Estimate the actively queried portion separately: if it does not fit in memory, disk reads can dominate latency.

## Replication and Erasure Coding

Three full copies take $3\times$ the original space. Erasure coding splits a block into $k$ equal-sized data fragments and adds $m$ parity fragments of the same size to recover lost data. Storing $k+m$ fragments instead of $k$ gives a storage amplification factor of:

$$\frac{k+m}{k}$$

For example, $k=10,m=4$, the theoretical amplification is $1.4\times$. In reality, small object packaging, fragmentation, repair space, checksums and metadata also need to be considered. Erasure coding can save space relative to replication but makes encoding, reconstruction and repair more expensive.

## Hot, warm and cold data

Don't assume that all historical data requires the same performance. Estimate separately:

- Hot data: frequently accessed, usually placed on high-performance media and possibly cached;
- Warm data: occasional access, cost and latency trade-offs;
- Cold data: archived, slow to read but low cost;
- Deletable data: Subject to TTL, user deletion and compliance requirements.

If only 1% of the data in the last 7 days is frequently read, cache and high-performance storage should be estimated around the working set rather than the entire historical capacity.

## Growth, headroom and recovery space

Reserve space for:

- Future growth and purchasing cycles;
- Compaction, temporary files and background migration;
- Replica reconstruction after node failure;
- Old and new data overlap during rebalancing;
- Backups, snapshots and cross-region copies;
- Free space needed to keep disk utilization below saturation.

A margin of 20%–30% can be used as a convenient assumption during interviews; realistic thresholds are determined by system behavior, speed of expansion, and failure recovery time.

## Capacity and throughput must be viewed together

A dataset may fit on one node even though its workload exceeds that node’s I/O operations per second (IOPS), sequential throughput or network capacity. Conversely, throughput requirements may force you to provision nodes with spare disk space. Check:

- Read and write operations per second and request size;
- Sequential or random access;
- Compression, compaction and write amplification;
- Replica and recovery traffic;
- Whether the working set fits in memory.

## Checklist

- [ ] Does the record size include storage overhead or just payload bytes?
- [ ] Did I separate daily growth from retained bytes?
- [ ] Are retention periods, deletions, and hot and cold tiering clear?
- [ ] Did I count indexes, derived data, replicas and backups?
- [ ] Is there room for migration, repair, and growth?
- [ ] Did I check storage capacity, IOPS and bandwidth?
