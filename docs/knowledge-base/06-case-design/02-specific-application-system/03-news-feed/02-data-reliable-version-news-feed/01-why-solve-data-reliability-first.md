# Why solve data reliability first?

## What a single database cannot protect

Even if the first version only has a few hundred QPS, more serious problems may occur:

- The Primary disk is damaged and the confirmed Post or Follow is lost;
- The database host is down and all reading and writing are unavailable;
- An operator accidentally deletes data, and there is no recoverable backup;
- The backup exists but has never been verified to be recoverable;
- The application receives a timeout and does not know whether the transaction was committed or rolled back.

These issues have nothing to do with user size. Protect business facts first, and then discuss using caching to improve throughput.

## Success semantics at this level

`POST /posts` returns successfully:

1. Post has been written to Primary’s persistent WAL;
2. The synchronous standby has also durably recorded the commit;
3. Even if the current Primary goes down later, the Post should not be lost due to a normal single machine failure.

Follow, Unfollow, and Delete use the same confirmation boundary.

## Target

| Target | Recommended Value |
|---|---|
| Single node failure RPO | 0 |
| Single node failure RTO | < 5 minutes |
| Region-level backup RPO | ≤ 5 minutes |
| Accidentally deleted recovery RTO | < 1 hour |
| Recovery drills | At least quarterly |

The specific number can be adjusted, but you cannot just write "high availability" without a verifiable goal.

[Back to the version guide](README.md)
