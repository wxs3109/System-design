# Optional: versioning and conflict resolution

How does the store know that two carts are a real conflict, and not just "old" and "new"? It compares the counters.

## The rule

Compare machine by machine. A missing counter is 0.

| First | Second | Result |
|---|---|---|
| A:2 | A:1 | The first is newer. Forget the second |
| A:2, C:1 | A:2 | The first is newer |
| A:2 | A:1, C:1 | A is higher in the first, C in the second. **A conflict: keep both** |

If one has *all* counters equal or higher, it knew the other one. If not, the two were made without knowing each other.

## What the client has to do

The counters must come back. When the shop reads the cart, it gets the value **and** its counters. When it saves, it sends these counters with it. This says: "I saw this version, and my change is based on it."

If the shop forgets this, each save looks as if it knew nothing, and there will be conflicts all the time.

## Putting two carts together

Take all things from both carts. `shoes, hat` and `shoes, socks` become `shoes, hat, socks`. No new thing is lost.

But there is a trap. On her laptop, Mia **removed** the shoes. On the phone they are still there. If we take everything from both, the shoes are back. So the cart must also remember what was removed: `shoes: removed`. This is the same idea as the mark for a deleted key.

There are ready data types that do this by themselves, called CRDTs: counters, sets and lists that can always be put together. Use one if it fits, and you do not have to think about the traps.
