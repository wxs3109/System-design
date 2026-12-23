# When to switch to fan-out on write

## Readiness checks

Switch to fan-out on write only when the following conditions hold:

- Outbox oldest age and consumer lag are within budget in the long term;
- The Shadow Validation discrepancy rate of Timeline, Following, and Followers is lower than the target;
- Any derived partition can be cleared and rebuilt from fact data;
- DLQ has clear processing and Rate-limited Replay procedures;
- Read Replica JOIN is still the main performance bottleneck.

## Worked decision: lag or missing data?

Suppose a shadow comparison finds 30 missing follower entries in 10,000. First compare at the same applied event position. If 28 entries appear after catch-up but two remain missing, the residual error rate is 0.02%. With a 0.01% budget, keep serving the join. Repair the two records, replay the affected partition and repeat the comparison before routing any readers to FeedItem.

A fast queue is not enough: once reads switch, a missing follower can mean a missing post.

[Next: News Feed: fan-out on write](../05-fan-out-on-write-news-feed/README.md)

[Back to the version guide](README.md)
