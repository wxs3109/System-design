# Consistency Models and Session Guarantees

A **consistency model** is a promise about what readers may see. Use one story for all of them:

- 10:00:00: Ana posts in a group: "Is the office open?"
- 10:00:05: Ben has read it, and his reply "Yes, until six" is saved. He sees the success message.
- 10:00:06: Cal opens the group on another replica.

## What each consistency model promises

| Model | What may Cal see? | The promise | Good for |
|---|---|---|---|
| Linearizability | Both messages, always | A finished write is visible to every later read | Locks, last seat, permissions |
| Sequential consistency | Both, only the question, or neither | Everybody sees one common order, but perhaps late | Shared state where delay is acceptable |
| Causal consistency | Both, only the question, or neither | Never an effect without its cause | Chat, comments |
| Consistent prefix | Both, only the question, or neither | An earlier state of one ordered history, without gaps | Replicated logs |
| Eventual consistency | Anything, even the reply alone | If writes stop and repairs finish, all copies agree | Counts, search, feeds |

The three rows in the middle look the same here, because these two messages depend on each other. They differ for unrelated messages. If Dan and Eva post about different things, causal consistency lets two readers see them in different orders. The other two do not.

Products use these names loosely. Ask what a client can observe, with which setting and on which read path.

## Linearizability for coordination

The system behaves as if there were one copy. Each operation takes effect at one instant between its start and its answer. So when `set(x=1)` has finished, every later `get(x)` returns 1, until somebody writes again.

You need this when a *decision* depends on the latest value: who owns the seat, who is the leader, whether access was withdrawn. To *claim* something, a fresh read alone is not enough. Two workers can both read "free" and then both take the task. Checking and claiming must be one step.

It costs waiting time, and during a partition it costs availability. A replica that lags cannot answer such a read. Even the leader must first make sure that it still is the leader.

## Sequential consistency versus linearizability

Ana changes her status on her phone at 10:00:00 and gets a success. At 10:00:02 she looks at her laptop and sees the old status. Sequential consistency allows this. It promises one common order for everybody, but this order need not follow the clock between two clients, and phone and laptop are two clients. Linearizability forbids it, because the write was finished before the read began.

If every device must show the change at once, you need linearizable reads. If only Ana's own devices must, a version number that they share is cheaper. See [session guarantees](#session-guarantees).

## Causal consistency across related events

Ben read the question before he replied. So the question **happened before** the reply, and nobody may see the reply without it. Dan's message about lunch has no such connection, so its position does not matter.

To enforce it, the reply carries a note: "depends on message 1". A replica that has the reply but not message 1 waits before it shows the reply. That needs no global order of all messages. It needs extra data, and sometimes a wait.

## Eventual consistency and convergence

"Eventually" gives no time and no rule. So add a target and measure it. For a feed: 99% of entries appear within ten seconds, and 99.9% within 60 seconds. Also decide which write wins in a conflict: of two versions of a post, the higher one.

## Session guarantees

Often it is enough that *one user* never sees something strange. Ana changes her nickname to "Annie". This is version 42 of her profile. Three replicas are at different points:

| Replica | Version | Nickname |
|---|---:|---|
| Home region | 42 | Annie |
| Local | 41 | Ana |
| Backup | 40 | Ana |

### Read-Your-Writes

**Problem:** Ana saves, reloads and sees "Ana". She thinks that it failed, and saves again.

**Promise:** after her own write, she sees that version or a newer one.

**How:** the save returns "version 42", and her next read says "at least 42". The local replica has 41, so it waits a moment or passes the read to the home region.

### Monotonic Reads

**Problem:** Ben sees "Annie", reloads and sees "Ana" again. Time runs backwards.

**Promise:** after a user has seen version 42, they never see an older one.

### Monotonic Writes

**Problem:** Ana creates an album and then adds a photo. The second write arrives first and fails, because there is no album.

**Promise:** the writes of one session are applied in their order.

### Writes-follow-reads

**Problem:** Ben reads version 12 of a document and comments on it. Another replica still has version 11, so the comment refers to a sentence that is not there.

**Promise:** a write comes after the version that its author had read.

## Example: Cross-region profiles

Reading the local replica takes 5 ms, and reading the home region takes 95 ms. The local replica is usually less than 50 ms behind. Ana's next read asks for at least version 42:

1. The local replica has version 42: answer at once.
2. It has version 41: wait up to 50 ms for the update.
3. Still 41: read from the home region.
4. The home region is unreachable: say so. Do not show version 41 as if it were current.

Ben opens the profile for the first time, so he sends no number. He gets "Ana" from the local replica in 5 ms, and that is fine for a moment. From then on he sends the version that he has seen, so that he never goes back. Only readers who need a certain version ever wait for it.

## Deletions and permission revocations

A post that appears ten seconds late is annoying. A post that is still visible after it was deleted can be a privacy incident.

Ben leaves the company at 10:00, and his access to a document is withdrawn. But each server caches permissions for ten minutes. A server that cached "Ben may read" at 09:59 still lets him in until 10:09.

| Measure | What it does |
|---|---|
| Send a message that clears the cached entry | Usually ends his access within a second, but the message can get lost |
| Shorten the cache time to 30 seconds | Limits the damage if the message is lost |
| Ask the authority on each sensitive read | Leaves no gap, but adds a call to each read |
| Refuse if the authority does not answer | Keeps the promise during a failure |

The last row is called *failing closed*. Choose it for private data, not for a public product page.

Deleted data can also come *back*. A document is deleted as version 8, and a delayed update with version 7 arrives. If an update creates a missing row, version 7 brings the document back. If it kept a tombstone with version 8, it sees that 7 is older and ignores the update.

The News Feed case [Deletion and Consistency](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/07-post-deletion-and-consistency.md#delete-process) works through this in detail.

## Choosing a consistency guarantee

Start at the top and stop at the first "yes":

1. Does a decision depend on the latest value, or can old data expose something private? Use a **linearizable** read. If you also claim something, such as a seat, check and claim it in one step at the authority.
2. Would an effect make no sense without its cause? Use **causal** consistency.
3. Would only the user who made the change be confused? Use a **session guarantee**.
4. Can the data be rebuilt, and is a delay harmless? Use **eventual** consistency, with a target and a repair.

Decide this for each read path. The same nickname can be read with a guarantee by its owner and without one by visitors.
