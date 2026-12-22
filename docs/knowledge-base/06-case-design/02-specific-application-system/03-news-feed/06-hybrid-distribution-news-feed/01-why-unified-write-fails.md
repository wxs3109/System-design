# Why unified WRITE fails

## Fifth Edition of Write Amplification

A post by an average author with 500 followers generates about 500 FeedItems. A post by a celebrity with 100 million followers may generate 100 million logical writes.

This leaves a small number of authors in charge:

- Queue backlog；
- FeedItem writing cost;
- Distribution Freshness (data visibility delay) P99;
- Invalid copy count for inactive followers.

## Trigger criteria

Count followers who will actually receive a FeedItem. Version 05 writes to all eligible followers, including inactive ones. Compare like units:

```text
writes per post   ≈ recipient count
writes per minute ≈ writes per post × posts per minute
```

For example, 500,000 recipients and 4 posts/minute mean 500,000 writes per post but 2 million writes/minute. That fits a one-million-write per-post budget yet exceeds an allocation of 1.5 million writes/minute. Switch the author to READ if either budget is exceeded or the oldest queued job is missing its freshness target.

Use different thresholds for entry and exit to avoid frequent switching at critical points.

## New trade-offs

| Mode | After posting | Home page read |
|---|---|---|
| WRITE | Write FeedItem for followers | Read FeedItem directly |
| READ | No large-scale fan-out | Pull from Author Timeline and merge |

READ saves writing, but increases fan-in when reading, so it is only used by authors whose distribution costs are particularly high.

[Return to the sixth edition directory](README.md)
