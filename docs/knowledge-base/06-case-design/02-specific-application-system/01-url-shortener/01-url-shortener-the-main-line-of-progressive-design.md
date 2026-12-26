# URL Shortener: progressive design

We follow the poster of the band: somebody makes the link, 50,000 people open it, and one day it has to stop working.

## Two requests and a few numbers

The whole service has two requests:

```text
POST /links   {"url": "https://tickets.example/…180 characters…"}
→ 201  sho.rt/k7Qm2xB

GET /k7Qm2xB
→ 302  go to https://tickets.example/…
```

The smallest version is one server and one table. The code is the key: `code → long address, end date`. Making a link is one `INSERT`, opening a link is one `SELECT`. For a small company, this is the finished system.

Now the numbers. They tell us which part will hurt:

| Question | Calculation | So |
|---|---|---|
| New links per second? | 100 million ÷ 86,400 ≈ **1,200** | A few servers can do this |
| Clicks per second? | 100 times as many ≈ **120,000**, at busy times perhaps 350,000 | Too many for one database |
| Links in 5 years? | 100 million × 365 × 5 ≈ **180 billion** | |
| How much space? | 180 billion × 500 bytes ≈ **90 TB** | Too much for one machine |
| How long is a code? | 62 letters and digits. 62⁶ = 57 billion is too few. 62⁷ = 3,500 billion is enough | **7 characters** |

One more thing helps us a lot: a link never changes its page. `k7Qm2xB` means the same today and in three years. So copies of it can lie everywhere without getting wrong. This also means that we never give the same code to somebody else, not even after its end date. The old poster is still on the wall.

So the work is in two places: finding codes that nobody else has, and answering very many clicks.

## Making a short code

Two people make a link at the same moment. They must not get the same code. Three ideas:

**Calculate it from the long address.** Take a hash of the address and keep 7 characters. The problem: two different addresses can give the same 7 characters. With 100 million links per day, this happens already on the first day. So you still need a check.

**Throw dice.** Take 7 random characters and try to save them:

```sql
INSERT INTO links (code, url) VALUES ('k7Qm2xB', 'https://tickets.example/…')
-- code is the primary key: if somebody has it already, this fails
```

If it fails, throw again. Even after five years, only 180 of 3,500 billion codes are taken. That is 5%. So 19 of 20 links work at the first try.

Never ask first "is it free?" and then save. Somebody else can take it in between. Let the database decide, in one step.

**Count.** The first link gets number 1, the next one number 2, and you write the number with 62 characters instead of ten. Nothing ever happens twice. But whoever has `k7Qm2xB` can guess that `k7Qm2xC` is also a link, and can open one after the other. And all servers need the same counter.

We take the **dice**. They need no counter, nobody can count up, and the price is a second try for a few links. [Counting](optional/optional-short-code-generation.md) also works, if you mix the numbers well.

**The own name.** The band wants `sho.rt/summer-tour`. This is the same `INSERT`. If the name is taken, do not throw dice. Say "409, already taken", and the band chooses another one.

**The answer got lost.** The band clicks "make", and the network breaks. It clicks again and gets a second code for the same page. Here, this hurts nobody: both work, and one row more is cheap.

## Answering all the clicks

A database server can answer perhaps 10,000 of these small questions per second. We need 35 times as much. But most clicks are for few links, and the answer never changes. So we keep copies closer and closer to the people:

```mermaid
flowchart LR
    P["Person"] --> E["CDN near the person"]
    E -->|not there| S["Our servers"]
    S --> C[("Cache")]
    C -->|not there| D[("Database")]
```

Say 90% are answered by the [CDN](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md). Then 35,000 per second come to us. If 90% of these are in the [cache](../../../05-general-design-patterns/01-cache-read-path/README.md), 3,500 per second reach the database. Now it is easy.

A cache entry is about 500 bytes. 100 million popular links need 50 GB. That fits into a few machines.

### Links that do not exist

Somebody printed a wrong code on 10,000 flyers. It is in no cache, because it does not exist. So each try goes to the database. The help is simple: also write "**k7Qm2xZ does not exist**" into the cache, for one minute.

### 301 or 302?

This question comes in nearly every interview.

- `301` means "moved **for ever**". The browser remembers it and does not ask again. Very cheap, but we see only the first click, and we can never stop this link in this browser.
- `302` means "**for now**, go there". Together with `max-age=0`, the browser asks each time.

We want to count clicks, and we want to be able to stop a bad link. So we take **302**.

## Stopping a bad link

On Tuesday at 10:00, we learn that one short link leads to a page that steals passwords. In **one minute** at most, it must not work anywhere.

Changing the row in the database is quick. The copies are the problem:

| Where | Keeps the old answer for |
|---|---|
| Browser | no time, because of `302` and `max-age=0` |
| CDN | as long as we told it |
| Cache | as long as we chose |

So: change the database, then delete the entry in the cache, and tell the CDN to throw its copy away. This usually takes seconds. But a message can get lost. So we also choose short times from the beginning: **25 seconds** in the cache, and **30 seconds** in the CDN. Add them up, because the CDN can take an old answer from the cache in its last second: 55 seconds. Even if every message gets lost, the link is dead at 10:01.

For a popular link, these times are still long enough. One question per place every 30 seconds is nothing.

The same with the end date. The band's link ends on Saturday at midnight. An answer at 23:59:50 may be kept for 10 seconds only.

## Counting clicks

The band wants to know how often the link was opened. The easy way is `clicks = clicks + 1` in the row of the link. For the poster, this is fine. For a link in a famous video, 20,000 people per second want to change the **same row**, one after the other. The click gets slow, only because we count.

So answer first and count later:

1. The server sends the person to the ticket page.
2. It writes a short note: "k7Qm2xB, 10:15:03". The notes go in small bundles to an [event stream](../../../04-Infrastructure-Components/07-event-streaming-platforms/README.md).
3. Every minute, a program adds them up: "k7Qm2xB, 10:15, 412 clicks", and writes one row.

20,000 changes per second become one per minute.

Do not forget the 90% that the CDN answers. Our servers never see them. The CDN writes its own list. The same program takes from it the clicks that the CDN answered alone, and adds them. (The others are already counted.)

If a server dies, the notes in its memory are lost, perhaps one second of clicks. For a number on a page, this is fine. Nobody pays by click here.

## Where 90 TB go, and what can break

No single machine takes 90 TB and all the copies. So [split the table](../../../02-core-concepts/08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md) by the **code**. Every click brings the code with it, so it needs exactly one machine. With 2 TB for each, that is 45 machines, each with two copies. The codes are random, so all machines get about the same number of links. The very popular ones are answered by the CDN and the cache.

| What breaks | What people see |
|---|---|
| The cache | Popular links still come from the CDN. The rest is slower, because the database answers more. Let only one request ask for each code |
| One database machine | Old links go on: a copy answers. For a new link, throw the dice again: the new code is probably on another machine |
| The click counting | The number stands still for a while. All links work |

### Say it in two minutes

> "There are two requests: make a link and open it. We make 1,200 per second and open up to 350,000, so opening must be cheap.
>
> The code has 7 random characters, and it is the primary key. If it is taken, the insert fails and I try again. That is rare.
>
> A link never changes its page, so I can cache it: first in a CDN, then in a cache, and only a few thousand questions per second reach the database. The table has about 90 TB, so I split it by code.
>
> I answer with 302, not 301. So we see the clicks and can stop a link. An answer lives at most 25 seconds in the cache and 30 in the CDN, so a bad link is dead within a minute.
>
> Clicks are counted later, from a stream. The price: the number is a minute late, and can be a little wrong."
