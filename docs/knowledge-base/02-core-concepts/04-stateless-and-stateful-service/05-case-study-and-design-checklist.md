# State Management Case Studies and Design Checklist

Two cases show the whole method: find the state, ask what its loss costs, and choose a place.

## Shopping cart: where should state live?

Ana puts a lamp into her cart on the phone and wants to pay on her laptop in the evening. Test three places against this:

| Place | Server restarts at noon | Laptop in the evening |
|---|---|---|
| Memory of one server | Cart is gone | Not there |
| Cookie on the phone | Still there | Not there |
| Shared cart store | Still there | There |

Only the shared store passes both tests, if Ana is signed in on both devices. Then the store finds the cart by her account. It is also the most work: each change is a remote write, and phone and laptop can change the cart at the same time.

At checkout, ask the price and stock again. The cart is a list of wishes, not a promise.

Another shop may have other tests. If its carts are needed only on one device, and may disappear when the cookie is deleted, then the cookie is good enough. The better place is the cheapest one that passes *your* tests.

## Video upload: durable multipart progress

Ana uploads a video of 2 GB. After 1.4 GB her train enters a tunnel. Must she start again?

Cut the file into parts of 10 MB. That makes 200 parts, and 140 have arrived. Suppose the API server restarts while Ana is in the tunnel. If the only list of finished parts was in its memory, and the storage cannot list them either, all 200 must be sent again. If it is stored durably, any server can tell her app: "These 60 are missing."

| State | Place |
|---|---|
| Upload number, owner, finished parts | Database or the object storage itself |
| The parts | Object storage |
| Nothing | API server |

The parts do not pass through the API server. It checks that Ana may upload, and gives her app a permission to write directly to the storage. So a restart of the API server does not stop a part that is on its way.

One moment is left. The app says "all parts are there, finish the video", and the answer gets lost. So it asks again with the same upload number. The server has saved the result and returns the *same* video, not a second one. If the list of parts is different this time, it refuses. See [Video Streaming](../../06-case-design/02-specific-application-system/05-video-streaming/01-video-streaming-progressive-design-mainline.md#ready-after-some-minutes).

## Common state management mistakes

| Claim | Ask back |
|---|---|
| "Our servers are stateless, so we are highly available." | And if the session store fails? |
| "Sticky sessions keep the state." | And if that server restarts? |
| "It is in the cache." | Who has the original? |
| "The lease prevents double work." | And if the first worker wakes up late? |
| "We have three replicas, so nothing can get lost." | And if somebody deletes the wrong table? |
| "We scale automatically." | And how many connections does the database allow? |

## State management worksheet

One row for each kind of state. This is the chat gateway from [the third lesson](03-long-connection-sticky-routing-and-connection-draining.md#case-chat-system) and the live scores from [the fourth](04-scaling-and-recovery-of-stateful-service.md#recovery-protocol):

| State | Authority | If the server dies | Recovery source | Time to recover | Who stops the old owner? |
|---|---|---|---|---|---|
| Open connections | Gateway | Users are cut off | Phones reconnect | Seconds for one phone, at least a minute for all 60,000 | Not needed |
| Live scores | One worker per match | Scores stand still | Snapshot and log | One to two minutes | Higher ownership number |
| Your state | | | | | |

## State management checklist

- When we say "done", where is it saved?
- Does losing a server cost time, annoy users or break a fact?
- What still works if the shared store is down?
- Do clients come back spread out, or all at once?
- Has somebody restored the data from the backup and *checked* it?
