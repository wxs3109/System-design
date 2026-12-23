# Understanding Product Guarantees and Their Limits

Managed systems can handle replication, leader election, routing, durable logs and eviction. They cannot infer which business outcome the application promised.

## From a product name to a usage contract

“Use a broker so messages cannot be lost” says nothing about publication, recovery or effects. A testable alternative is:

> Commit the event intent with the business record. Require the relay to wait for the configured replica acknowledgments before marking the event published. Consumers deduplicate by event ID. Monitor the oldest pending event, rehearse replay and reconcile the derived view against the source.

This states what the application relies on and what it must implement itself.

## Questions to ask about a guarantee

1. **Object:** does the guarantee cover a key, partition, transaction or entire system?
2. **Operation:** do reads, writes, conditional updates and batches have different guarantees?
3. **Topology:** does the guarantee survive a node, zone or regional failure?
4. **Configuration:** which replica counts, acknowledgments, read settings and routes are required?
5. **Failure:** can a timeout hide success? Which operations continue during a partition?
6. **Recovery:** can failover expose stale reads, duplicates, lost acknowledged writes or conflicts?

Do not label a whole database CP or AP. Check the operation, configuration, topology and client read path.

## Which internals can remain a black box?

In an application design interview, these details can often stay inside the component:

- Consensus message formats and election code;
- Storage page layout and on-disk log format;
- A broker controller's internal state machine;
- The implementation of cache slot migration;
- The exact placement algorithm for object replicas.

The application still needs answers to these questions:

- Which failure domains must durably acknowledge a write before success?
- Can reads be stale, and for how long?
- Which keys or partitions share an ordering guarantee?
- Can a message be delivered more than once?
- Which operations can cross a partition boundary?
- What recovery objectives have been verified by restoring a backup?
- Which quotas, hotspots and costs limit capacity?

## When you need to know more

Study the underlying mechanism when:

- The documented guarantee does not explain observed behavior;
- Tail latency, cost or hotspots drive the design;
- The database, broker or scheduler itself is the subject of the design;
- The interviewer asks how replication, quorums or consumer rebalancing work;
- Two products expose similar APIs but behave differently during failure.

Focus on internals that change a choice, guarantee or recovery procedure.
