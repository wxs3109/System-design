# Design a News Feed

Mia writes: "Snow!" Her friend Ben opens the app a little later. He sees the newest posts of all the people he follows, the newest at the top. Mia's post is there.

Build this page, the **feed**.

## The numbers

| | |
|---|---|
| People who use it on one day | 500 million |
| Each of them opens the feed | 10 times per day |
| Each of them writes | 1 post per day |
| Each of them follows | 200 people on average, at most 5,000 |
| Some accounts are followed by | tens of millions |
| Speed | 99% within 500 ms |

## What it promises

- The feed is sorted by time, the newest first.
- A new post is there after some seconds, at most after one minute.
- When new posts arrive while Ben scrolls down, he sees no post twice, and none is skipped because of them.
- A deleted post disappears. If Ben stops following somebody, their posts disappear, too.
- If a program deletes posts by mistake, we can bring them back: all but the last 5 minutes, and within one hour.

Not part of the task: sorting by "what could be interesting", advertisements, and messages between people.

## How to use this case

First, take 30 minutes and [try it yourself](02-news-feed-review-and-practice.md). Then read [the design](01-news-feed-progressive-design-mainline.md) step by step.
