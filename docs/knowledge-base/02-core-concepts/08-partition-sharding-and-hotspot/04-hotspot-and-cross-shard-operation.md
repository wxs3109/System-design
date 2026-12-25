# Hotspots and Cross-Shard Operations

Sharding divides the data. Two problems remain: too much work for *one* shard, and work that needs *several* shards.

## Identifying the source of a hotspot

The social network has 16 shards. On average, each one is at 30% CPU. Everything looks fine, but some users wait for seconds. The average hides that shard 5 is at 98%.

So look at each shard, and then ask what is hot:

| What you see | What is hot | What helps |
|---|---|---|
| Shard 5 is busy, and one post gets most of the requests | One **key** | A cache, or splitting this key. More shards do not help |
| Several partitions on shard 5 are busy | Too many busy **partitions** on one machine | Move some of them |
| The newest range is always busy | The **key design**: it grows with time | Another key |
| All shards are quiet, and users still wait | Something that all shards **share**, such as a login service | Look there |

## Read hotspots

A famous singer posts a photo, and 50,000 people per second open it. One shard can answer 10,000.

Put copies in front. If each of 100 servers keeps the post in its own memory, and asks for a new copy only once per second, the shard gets about 100 reads per second instead of 50,000.

The price is that people may see something up to one second old. This is fine for a photo. It is fine for *looking at* a seat map. It is not fine for the decision "is this seat still free?" or "may this person see it?". Those ask the shard that owns the data.

## Write hotspots

Now the same photo gets 5,000 likes per second. Every like adds 1 to the same row, and one row can take only about 500 changes per second here. A cache does not help, because the changes have to go somewhere.

Split the counter: 20 rows instead of one, and each like chooses one at random. That is 250 per second and row. To show the total, add up 20 rows, or let a job do it every few seconds.

Before you split, ask what must be decided together. A sum can be split. "Is seat 12 free?" cannot: there is only one seat 12.

## Cross-shard reads

A search has to ask all 20 shards and waits for the slowest. Each shard is fast enough in 99% of the cases. If the shards are slow independently of each other, all 20 are fast in $0.99^{20}\approx82\%$ of the cases. So about 18% of the searches are slow, although each shard looks good. In general:

$$
P(\text{at least one is slow}) = 1-p^N
$$

This is the [fan-out](../02-latency-throughput-and-tail-latency/04-tail-latency-and-fan-out.md#why-fan-out-amplifies-tail-latency) that you know from the second topic.

What helps, best first:

1. **Ask one shard.** Keep a second table that is sharded for this question. It costs a second write and is a little late.
2. **Ask fewer.** Search the last month first.
3. **Do not wait for all.** After 200 ms, show what you have and *say* that it is not complete, if the product allows that.

## Cross-shard writes and transactions

Ana sends 20 points to Ben. She is on shard 2, and he is on shard 5. Shard 2 takes 20 away, and then the program crashes. The points are gone.

First ask whether they can be on the same shard. If not, the [next topic](../09-concurrency-control-and-distributed-transactions/README.md) shows two ways: two-phase commit and sagas. Most cross-shard writes need neither. The search index and the statistics can follow a second later.

## Multi-tenant hotspots and fairness

In a system for companies, the hot spot is often one *customer*. A thousand companies share a shard. One of them starts 100 reports at 9:00, and 999 others wait.

Go in this order: first a limit per customer, for example 10 queries at the same time. Then different queues for reports and for people who are waiting. If the customer is really that large, a shard of their own.
