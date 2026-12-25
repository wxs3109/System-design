# Distributed Unique IDs

## Requirements for an identifier

A database that counts 1, 2, 3 is the simplest way to number things. Why look for anything else? Three situations break it:

- **There are eight shards.** Each one counts 1, 2, 3, so order 57 exists eight times.
- **The phone is offline.** It needs a number for a new note *now*, without asking anybody.
- **The number is visible.** Your order has number 1,204 today and 1,310 tomorrow. Now a competitor knows how much you sell. And everybody can try number 1,205.

So ask before you choose: who creates the number? Who can see it? Must it sort by time? How long may it be?

## Comparing ID generation strategies

| Kind | Looks like | Good | Bad |
|---|---|---|---|
| **Counter in the database** | `1204` | Short, simple | One place must be asked. Shows how much you sell |
| **Blocks** | Server 1 gets 1–1,000, server 2 gets 1,001–2,000 | Asks only once per 1,000 | Gaps, if a server stops. Not in order of time |
| **Random (UUID v4)** | `f47ac10b-58cc-4372-…` | Anybody can create one, offline. Cannot be guessed, if made with a secure generator | Long. New rows land everywhere in the index |
| **Time + random (UUID v7, ULID)** | Begins with the time | Created offline, and new rows are close together | Shows when it was created |
| **Time + machine + counter (Snowflake)** | A 64-bit number | Short, about in order of time, very fast | Needs clocks and machine numbers |
| **Hash of the content** | `sha256:9f86d0…` | The same file gets the same ID | Changes when the content changes |

Why does "everywhere in the index" matter? An index is sorted. If new IDs grow with time, all new entries go to the end, and that is fast. Random ones go to many different places, and that is slower in a very large table.

Two random IDs can be the same. With 122 random bits, this is so unlikely that you can ignore it in planning. Still keep a unique key in the table.

## Snowflake-style identifiers

How can 1,000 machines create numbers without asking each other, and never the same one? Put three parts together:

| Time in ms | Machine | Counter within this ms |
|---|---|---|
| 41 bits | 10 bits: 1,024 machines | 12 bits: 0 to 4,095 |

Two machines differ in the second part. On one machine, two numbers differ in the time or in the counter. So one machine can create 4,096 numbers per millisecond.

Because the time comes first, larger numbers are *about* newer. Not exactly: the clocks of two machines differ by some milliseconds.

What can go wrong?

- **The clock goes back.** The machine is in a millisecond that it has already used, and it creates the same numbers again. So remember the last time, and wait until the clock has passed it.
- **Two machines have the same number.** Then all protection is gone. Give the numbers out from one place, for a limited time.
- **The counter is full.** Wait for the next millisecond. Do not begin at 0 again.

If you divide data by *ranges* of such IDs, all new rows go to the last shard. Divide by a hash of the ID instead.

## Public and internal IDs

You can have both: a short number inside, and a random one in the link: `/orders/x7Kp2mQ9`. Then nobody sees how much you sell, and nobody can guess the next one.

But **an ID is not a permission.** Links are forwarded, saved and logged. Whoever opens order `x7Kp2mQ9` must still be asked: is this yours?

## Resource IDs and idempotency keys

One export produces several different numbers. Mixing them up causes real errors:

| Number | Answers | Ana asks for an export. The worker crashes once |
|---|---|---|
| `idempotency_key` | Is this the same *wish*? | Created by her app. Stays the same if it sends the request again |
| `operation_id` | Which export? | One |
| `attempt_id` | Which try? | Two: the first worker and the second |
| `event_id` | Which message? | "Export finished": one, even if it is delivered twice |
| `resource_id` | Which file? | One |

Typical mistakes: a new `idempotency_key` for each try gives two exports. The same `attempt_id` for both workers means that you cannot tell the late result of the first one from the second.

## Choosing a short code for a URL

A link shortener needs codes such as `aZ3k9Qx`. With 62 characters (a–z, A–Z, 0–9) and seven places, there are $62^7\approx3.5$ trillion codes. Choose one at random, and insert it only if it is free.

How often is a code taken? If 35 billion links exist, 1% of all codes are used. So about 1 in 100 attempts must be repeated. That is no problem. See the [URL shortener](../../06-case-design/02-specific-application-system/01-url-shortener/README.md).

## Identifying operations and worker attempts

The same idea in a larger system: [From Item to Operation](../../06-case-design/03-platform-system/01-multi-tenant-data-platform/01-system-design-mainline/08-from-item-to-operation-define-how-to-become-a-run.md#triggers-and-submission-keys). One operation has several attempts, and the attempt with the highest number may save the result.

## Identifier design checklist

- Who creates the ID? Does it work without a network?
- What happens if two are the same? Who notices?
- What does it tell a stranger?
- Does it have to sort by time, or do you need a real sequence number?
- What happens if the clock goes back?
- Is there still a check of permission behind it?
