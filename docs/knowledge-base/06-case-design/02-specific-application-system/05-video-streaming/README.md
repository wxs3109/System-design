# Design a video streaming service

Mia uploads a film about her garden, 20 minutes and 4 GB. A little later, Ben watches it in the train on his phone, and Ana at home on a large television. For both it starts quickly and does not stop. Build this.

## The numbers

| | |
|---|---|
| Watched per day | 100 million hours |
| New videos per day | 500,000, on average 10 minutes |
| The video starts | within 2 seconds |
| A new video can be watched | after some minutes |

## Three pages

Take 20 minutes before you read [the design](01-video-streaming-progressive-design-mainline.md), and answer these questions on paper:

- Ben has a bad connection, and Ana a very good one. What do you send to each of them?
- A film of 20 minutes needs an hour of work on one machine. How can it be ready after some minutes?
- 100 million hours per day, with 3 Mbit per second for each person: how many bits per second is that? Which machines can send this?
