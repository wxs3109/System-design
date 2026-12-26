# Consistency Decisions and Verification by Case

Use this lesson to check yourself. Cover the right side of the first table and decide before you look.

## Compare consistency requirements

For each operation, ask the two questions of this topic: what must never happen, and what do we do when the authority cannot be reached?

| Operation | What must never happen | What may be late | During a partition |
|---|---|---|---|
| Payment | Two charges for one purchase | Receipts, reports | Keep it pending, and look it up by its key |
| Seat booking | Two owners of one seat | The seat map | Refuse to confirm |
| Cart edit | An edit that is lost or applied twice | The view on other devices | Accept it, and check price and stock at checkout |
| Feed post | A deleted post that is shown | Followers' feeds, counts | Refuse the post if it cannot be saved. Deliver it later if only the delivery fails |
| Chat message | A message that was confirmed and is then lost | "Online" and "typing" | Show it as pending |
| Permission | Access after it was withdrawn | A newly granted permission | Refuse |
| Like | Two likes by one user on one post | The total | Show "not confirmed yet", and send it again with the same key |
| Search | A result that the user may not see | New entries | Show older results, but still check access |

Most operations have a strict core and a loose edge. Finding the border between them is the design work.

## Payment and ledger integrity

A customer pays 50 euros. The shop calls the payment provider, and the reply never arrives. Was the customer charged?

| Reaction | Result |
|---|---|
| "It failed, please pay again" | Perhaps two charges |
| "It worked" | Perhaps no money |
| "Pending", then ask the provider with the same key | The truth, a little later |

What makes the third one possible:

1. **Before** the call, save the payment as `PENDING` with a key. If saving fails, do not call.
2. Send the same key with every attempt. This is safe only if the provider promises to charge once per key. Without that promise, do not send the payment again. Ask for its status.
3. When the result is known, save the status and the ledger entries in *one* transaction.
4. A regular comparison with the provider's list finds payments that stay pending.

A refund is a new entry. The old one is never changed.

## Seat ownership during a partition

One shard decides for each seat. It gives a hold only if the seat is free, and confirms only the order that has the hold.

Two regions can sell at the same time if each has its *own* seats, for example rows 1 to 20 and rows 21 to 40. They cannot sell the same seat and choose a winner later, because one customer already has a confirmation.

## News Feed visibility

The post and its delivery task are saved together. The author reads her own profile with a minimum version. Followers get the post in the background, 99% of ordinary entries within ten seconds. Each feed entry is unique, so a repeated task does no harm. Each read checks whether the post was deleted. The [first lesson](01-first-define-the-object-and-scope-of-consistency.md#news-feed-visibility-and-deletion) shows the timeline. Compare [write reliability](../../06-case-design/02-specific-application-system/03-news-feed/01-news-feed-progressive-design-mainline.md#prepare-the-list-before-ben-asks) and [caching and invalidation](../../06-case-design/02-specific-application-system/03-news-feed/01-news-feed-progressive-design-mainline.md#deleted-not-followed-any-more-and-just-followed).

## Conversation ordering in chat

Order matters inside one conversation, not between conversations. So each conversation has one writer that numbers its messages:

1. The phone sends a message with its own ID. After a timeout it sends the same ID again, and the writer recognizes it.
2. The writer gives it the next number, for example 58, and confirms after enough replicas have saved it. Only then does the phone show a checkmark.
3. Ben's phone has message 56 and receives 58. It sees the gap and asks for 57.

## From requirements to verification

A guarantee that was never tested is a hope. Turn each promise into a number to watch and a failure to cause:

| Promise | Watch | Cause this failure |
|---|---|---|
| One owner per seat | Seats with two confirmed orders: 0 | Cut the connection between replicas and let the old leader wake up |
| One charge per purchase | Purchases with more than one successful charge at the provider: 0 | Drop the reply after the charge. The client must ask for the result first, and retry only while the provider still remembers the key |
| Users see their own changes | Reads below the requested version: 0 | Slow down the replica that answers, then switch leaders |
| 99% of ordinary feed entries appear within ten seconds | Share of the *expected* entries that appeared in time | Stop the workers for five minutes, then start them |
| Withdrawn access ends | Successful reads after the withdrawal: 0 | Lose the message that clears the cache |
| Deleted data stays deleted | Deleted items that are found again | Replay old updates, and restore a backup |

## Monitoring consistency guarantees

Two kinds of numbers belong on the screen. The first kind shows a **broken promise**: a count that should be 0 and is not, or a share that fell below the agreed 99%. It should wake somebody. The second kind is an **early warning**, such as replica lag or waiting events. It tells you where to look.

Check too whether a number can prove the promise at all. A customer who was charged twice, with two correct entries, passes the check "every charge has a ledger entry".

## Failure tests

Start in a test environment. Check three things each time: was the promise kept during the failure, what did users see, and did the system recover without manual work?

## Example interview answer

> Each seat has at most one confirmed order. The seat's leader checks the hold and saves the change on a majority of replicas. Without a majority, customers can still see a map with its age, but nobody can confirm. After a timeout, the client asks with the same key. I would watch for seats with two orders, which must be zero, and for refused writes. The test is to cut off the leader, let a new one take over and wake up the old one.
