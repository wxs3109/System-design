# Back-of-the-envelope template

## Input assumptions

- Active users and operations per user per day:
- Requests per operation, read/write ratio and peak factor:
- Average and large record or object sizes:
- Retention period and growth rate:

## Estimates that affect the design

- Average and peak requests per second by path:
- Daily growth and total retained storage:
- Ingress, egress and internal bandwidth:
- Cache working set, hit ratio and miss traffic:
- Required service instances, partitions and disks:
- First bottleneck and proposed change:

## Sanity checks

- Are the units consistent, including bits versus bytes?
- Did I distinguish average rates from sustained peaks and bursts?
- Did I separate source data, replicas, indexes and metadata?
- Which [assumptions](../01-Back-of-the-Envelope/README.md#whiteboard-assumptions-versus-measurements) need measurements?
