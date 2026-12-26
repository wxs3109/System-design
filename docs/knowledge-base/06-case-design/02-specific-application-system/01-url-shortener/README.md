# Design URL Shortener

A band prints a poster. The address of the ticket page has 180 characters, and nobody will type that. So the poster says `sho.rt/k7Qm2xB`. Whoever opens it lands on the ticket page.

Build the service that makes these short links and sends people to the right page.

## The numbers

| | |
|---|---|
| New links | 100 million per day |
| Clicks | About 100 for each new link |
| A click may take | less than 100 ms for 99% of the clicks |
| Links are kept | 5 years, or until the end date that the owner chose |

## What it promises

- One short link never leads to two different pages.
- Opening a link is fast and almost always works. This is more important than making new links.
- Nobody can simply count up and open other people's links.
- The number of clicks may be a few minutes late and a little wrong.

Not part of the task: accounts, changing the page behind a link, and big reports about visitors.

## How to use this case

First, take 30 minutes and [try it yourself](02-url-shortener-review-and-practice.md). Then read [the design](01-url-shortener-the-main-line-of-progressive-design.md) step by step.
