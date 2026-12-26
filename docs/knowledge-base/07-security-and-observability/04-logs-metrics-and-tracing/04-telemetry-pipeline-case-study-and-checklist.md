# Numbers from the browser, and your turn

All servers are green. But Mia's phone shows a white page since the last update, because of a mistake in the JavaScript. No request ever reaches a server. So the server cannot know it. Only the **browser** can.

## Collecting events from browsers

So the page itself reports: "page opened", "order pressed", "error in line 80". This is harder than on a server, because the page can disappear at any moment.

**Not each one alone.** Thirty events per minute would be thirty requests. So collect them, and send when there are 25, or after 10 seconds. If the page crashes, you lose at most the last 10 seconds.

**The last ones.** Mia closes the page, or changes to another app. A normal request is then often cut off. The browser reports that the page is now *hidden* (`visibilitychange`). This is the last moment on which you can rely. For it, there is `navigator.sendBeacon`: the browser sends the data even after the page is gone.

**No network.** Mia is in the train. So keep the events in the browser (IndexedDB) and try again later. Set a limit, for example 1 MB, and throw away the oldest ones first.

**Twice.** The server saved the events, but its answer got lost. The browser sends them again. So each event gets a number when it is made, and the server ignores numbers that it already knows. ([As always](../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md).)

**The wrong clock.** Mia's phone is five minutes fast. So the browser also sends the time *at which it is sending*. The server compares this with its own clock and corrects all events by about this difference.

And since *everybody* can send such events, never use them for a bill.

## Your turn: an evening with few orders

Take 15 minutes. The pizza service is broken again. You know this:

- Orders per minute: normally 300, now 130.
- Order service: 0.1% errors, 0.2 seconds, everything as usual. But only 130 requests per minute.
- The website: as every Friday, 500 people per minute fill their basket.
- At 19:05, there was a new version of the *website*.

## Self-check

1. Is the problem in the order service?
2. Where do you look next?
3. What do you do first, before you have understood it?
4. Which number would have shown it at 19:06?

## Answers

1. No. What reaches it goes well. The requests are missing. So the problem is *in front of* it.
2. The events from the browser: how many people press "Order", and what happens then? Count by browser. Perhaps: "Safari: error in line 80, since 19:05". 170 of 300 orders usually come from phones with Safari.
3. Go back to the old version of the website. It takes two minutes. You can look for the mistake afterwards.
4. "Of the people who fill the basket, how many order?" It falls from 60% to 26% at once. And errors in the browser, for each version.
