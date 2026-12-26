# CDN and Edge Delivery

A museum in Amsterdam shows its paintings on a website. A photo has 2 MB. A visitor in Sydney waits a long time for it, because each trip there and back takes 0.3 seconds, and loading a page needs many trips.

## A copy near the visitor

The light in the cable cannot go faster. But the photo can come nearer. A **CDN** (content delivery network) has machines in hundreds of cities, and each of them can keep a copy:

```mermaid
flowchart TD
  V[Visitor in Sydney] -->|near, 0.01 s| E[CDN machine in Sydney]
  E -.->|only the first time, 0.3 s| O[Museum server in Amsterdam]
```

The first visitor in Sydney still waits, because the CDN must fetch the photo. All the others get it from Sydney. The machine near the visitor is called the **edge**, and your own server is the **origin**.

It also saves a lot of work. In a month, people load 10 million photos:

| | From the origin |
|---|---:|
| Without a CDN: 10 million × 2 MB | 20 TB |
| With a CDN and 95% hits | 1 TB |

A CDN is good for things that **many people read and that are the same for all**: pictures, films, the program files of a website. It does little for "my tickets", which only one person reads.

## Cache keys are central to correctness

The CDN keeps each answer under a name, the **cache key**. Normally this is the address. If two requests have the same key, the second one gets the answer of the first. So a mistake in the key is a real mistake:

| Mistake | What happens |
|---|---|
| **Too little in the key.** The page is in Dutch or English, chosen by a header, but the key has only the address | An English visitor gets the Dutch page |
| **Too much in the key.** The address ends with `?visit=7001`, a new number for each visit | The same photo is saved again for each visit, and every request is a miss |

The rule: put in the key what changes the answer, and nothing else.

The worst case is a private page. Ana opens `/my-tickets`. If the CDN keeps the answer, Ben opens `/my-tickets` and sees Ana's tickets. So the server must say with each answer whether it may be kept:

| Header of the answer | Meaning |
|---|---|
| `Cache-Control: public, max-age=3600` | Everybody may keep it for an hour |
| `Cache-Control: private` | Only Ana's own browser may keep it, not the CDN |
| `Cache-Control: no-store` | Nobody may keep it |

## TTL, Cache-Control and stale content

The museum changes the photo of painting 17. The CDN has the old one in 200 cities. How do the visitors get the new one? There are three ways:

**Wait.** After `max-age`, the CDN asks again. With one hour, the change takes up to an hour. For an opening time, this may be too long.

**Delete it.** You tell the CDN: "forget `/photos/17.jpg`". This is a **purge**. It takes some seconds or minutes until all cities have done it. And it does not reach the browsers of the visitors, which have copies of their own.

**Use a new name.** The new photo is `/photos/17-v2.jpg`, and the page now points to it. Nobody has an old copy of a name that has never existed. So each file can stay in the CDN for a year. This is the best way for pictures and program files. Build tools do it by themselves, with names such as `app.8f31c2.js`.

The page itself, `/paintings/17`, cannot change its name. So give it a short time, for example one minute, and give the files on it a long time.

## Redirects: caching versus counting

A **redirect** is a short answer that says "go to this other address". The museum prints a QR code next to painting 17. It contains `https://go.museum.example/p/17`, and that address sends the visitor to the page of the painting.

The printed code can never change, but the page behind it can. So the museum wants three things: it should be fast, the target can be changed, and every scan is counted.

There are two kinds. **301** means "moved for ever", and **302** means "for now, go there".

A 301 sounds good, because the phone remembers it and does not ask again. That is exactly the problem. If painting 17 gets a new page, the phone still opens the old one, and you cannot reach into the phone. And you never hear of the second scan. So the museum takes **302**.

Now choose who may remember it. One city, with one CDN machine, has 20 scans per minute, so 1,200 in an hour. Some phones scan twice:

| Header on the 302 | Who answers | Who sees all 1,200 scans? |
|---|---|---|
| `no-store` | Always the museum server | The museum server |
| `max-age=0, s-maxage=60` | The CDN, for 60 seconds. The phone must ask again | The CDN, in its log |
| `max-age=3600` | First the CDN. The second time, the phone itself, for an hour | **Nobody** |

`max-age` is for everybody. If there is also an `s-maxage`, shared caches such as a CDN take that one instead.

With the second line, the museum server gets only one request per minute from this city, 60 in the hour. If it counted by itself, it would say 60 instead of 1,200. So count in the log of the CDN. If you need every scan at once, take `no-store` and pay with more requests.

**Do not make the visitor wait for the counter.** Send the redirect first, and put "17 was scanned" into a [queue](../06-task-queues-and-pub-sub/README.md). If the counter is broken, visitors still get to the painting.

## Range requests and large objects

The museum also has a film of 1 GB. Nobody loads it in one piece. The film is cut into parts of a few seconds, each a file of its own, and the player loads one after the other. For a CDN, these are simply small files that never change. If a visitor jumps to minute 20, the player loads the parts from there.

For a large file that is not cut, such as a 1 GB archive, the browser can ask for a piece: `Range: bytes=500-999`. This is also how a download goes on after the connection was lost.

### Film links for members

A CDN gives a file to everybody who knows the address. For members, the server checks the membership and then gives out an address with a signature and an end time. The CDN checks the signature before it sends anything. Until the end time, anybody who has the address can use it, so keep the time short. It is the same idea as the [download address of an object storage](../../03-data-and-storage/06-large-object-and-object-storage/README.md).

### Do not forget the origin

A CDN with 95% hits means that your server sees only 5%. Then somebody purges *everything*, and for some minutes nearly all requests come to Amsterdam, 20 times more than usual. So delete single files, not everything. Many CDNs can also put one large cache in front of the origin. Then 200 cities ask this one, and only it asks you.
