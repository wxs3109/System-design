# Metrics Monitoring: case review

The short answer to the [practice](02-metrics-monitoring-review-and-practice.md).

| Question | Answer |
|---|---|
| Space for 15 days? | 130 TB with 100 bytes, 2.6 TB with 2. Points of a series lie together, and only the changes are saved |
| Label "customer"? | Millions of new series. The memory is full. A limit for each team |
| One year? | For each hour: smallest, largest, sum, number |
| Alarm? | Only after some minutes. One message for many servers |
| No data? | This is an alarm, too |
| Monitoring is dead? | A second, simple service misses its sign and calls |
