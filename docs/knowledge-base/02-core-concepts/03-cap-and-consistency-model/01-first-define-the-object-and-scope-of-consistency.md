# Defining the Object and Scope of Consistency

## Consistency is not a global switch

Nobody can test "the data must be consistent". Take one button instead: Ana likes a post. Three questions turn the wish into a promise:

| Question | Answer for the like |
|---|---|
| What must never happen? | Ana has two likes on the same post |
| Who must see the change, and how soon? | Ana at once. Everyone else sees the new total within five seconds |
| What if that is impossible? | The button shows "not confirmed yet". The total keeps its old value |

One button already needs two different guarantees: a strict one for Ana's like and a loose one for the total. So write each promise in this form:

> After **this operation** succeeds, **this observer** sees **this result** within **this time**. If it cannot, **this** happens instead.

## Authoritative facts and derived data

### Source of truth

The row "Ana likes post 7" is an **authoritative fact**. If it is lost, nothing else can tell you that it existed. Protect it with a rule in the database: a unique key on `(user_id, post_id)` makes a second like impossible, even if the request is sent twice.

Say exactly when the fact counts as saved. A row stored on a majority of replicas is not the same as a request held in one server's memory.

### Derived data

The total "1,205 likes" is **derived**: count the rows and you have it again. Search indexes, feed inboxes and reports are derived too. They may be late, and they may even be wrong for a while, because they can be repaired.

A view can be rebuilt only if you kept its source, either the rows or the events, and only if you have tried it.

### One feature can need several guarantees

| Time | Saved likes | Ana sees | Others see |
|---|---:|---|---:|
| 10:00:00 | 1,204 | an empty heart | 1,204 |
| 10:00:01, Ana's like is saved | 1,205 | a full heart | 1,204 |
| 10:00:04, the total is updated | 1,205 | a full heart | 1,205 |

For three seconds the two views disagree, and no promise is broken. If the update of the total gets lost, a regular recount repairs it. If Ana's *row* got lost, no recount could help.

## Choose guarantees by the cost of a violation

Ask of each piece of data: what happens if somebody acts on a value that is a few seconds old?

| What happens | Example | Guarantee | If the authority is unreachable |
|---|---|---|---|
| Money, stock or privacy is lost | Ledger, last seat, access rights | The authority decides, one change after the other | Refuse, or wait without confirming |
| A user's own change seems to vanish | Edited profile | The user sees this version or a newer one | Wait for a replica, or say that it is not available |
| A number is briefly wrong | Like count | Copies catch up through regular repair | Show the old number |
| Old text is shown | Product description | A copy with a limited age | Show the copy until it expires |

The strict rows cost waiting time, and sometimes they refuse. The loose rows move the work elsewhere: into repair, monitoring and explaining oddities to users. Neither is free, so do not pay for the first row where the third is enough.

## State a testable invariant

An invariant is useful when a test can break it:

| Vague | Testable |
|---|---|
| No double booking | For each `(show_id, seat_id)`, there is at most one valid `CONFIRMED` owner at any time |
| Payments are correct | In each currency, debits equal credits. A request key that is reused with another amount is rejected |
| Names are unique | A username, after removing case and spaces, exists once |
| Limits work | A tenant's reservations plus its actual use never exceed its quota |

The last one shows why the *scope* matters. A tenant may store 100 GB and uses 95. Two servers each receive an upload of 5 GB. Both read "95 used", both accept, and the tenant has 105 GB. Each server checked the rule, but the rule covers all servers. So one place must check and reserve in the same step.

So ask for each rule: does it cover one row, one shard, one tenant or every region? Try to keep rows that share a rule together, before you think about a transaction across machines.

## News Feed visibility and deletion

Ana publishes a post and deletes it six seconds later. Follow it through the system:

| Time | What happens | What readers see |
|---|---|---|
| 10:00:00 | The post and the task of delivering it are saved together | Ana sees it on her profile |
| 10:00:04 | The post reaches Ben's feed | Ben sees it |
| 10:00:06 | Ana deletes it. The database keeps a marker: "post 7 deleted, version 2" | Nobody may see it from now on |
| 10:00:09 | The late delivery task adds the post to Cal's feed | Cal must not see it |

Publishing and deleting need different promises:

- **Publishing may be late.** For ordinary authors, 99% of the entries that a reader may still see appear within ten seconds and 99.9% within 60 seconds. A missing entry can be added later, as long as the post still exists.
- **Deleting may not.** Feeds and caches are cleaned in the background, so they still contain the post for a while. Each read therefore asks the authority: does this post still exist? That check hides it from Cal.

The marker is called a **tombstone**. [Keep it](04-replication-quorum-and-conflict-handling.md#read-repair-anti-entropy-and-tombstones) until no late task and no old replica can bring the post back.

Compare [Post deletion and unfollowing](../../06-case-design/02-specific-application-system/03-news-feed/03-read-the-extended-version-news-feed/03-caching-replicas-and-consistency.md#post-deletion-and-unfollowing) and [Derived indexes](../../06-case-design/02-specific-application-system/03-news-feed/04-asynchronous-index-version-news-feed/02-outbox-events-and-derived-indexes.md#derived-index).

## Consistency worksheet

Fill in one row for each operation that needs its own guarantee:

| Operation | Authority or derived view | Invariant | Normal visibility | During a partition | Recovery |
|---|---|---|---|---|---|
| Like a post | Like rows | One like per user and post | The user at once | Show "not confirmed yet" | Send it again. The unique key prevents a second like |
| Show the total | Derived from the rows | None | Within five seconds | Show the old total | Count again |
| Confirm a seat | Inventory shard | One owner per show and seat | Everyone who books, at once | Refuse | Look up the order before trying again |

"During a partition" means: while parts of the system cannot reach each other. The next lesson is about that column.
