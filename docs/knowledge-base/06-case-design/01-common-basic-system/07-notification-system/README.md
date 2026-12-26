# Design a Notification System

Mia uses an online shop. Today she gets a code for her login, a message "your shoes are on the way", and an advertisement for boots. Three teams of the shop want to send them, and none of them wants to learn how email, SMS and push work.

Build one service that sends messages for all teams.

## The numbers

| | |
|---|---|
| Messages per day | 10 million push, 5 million emails, 1 million SMS |
| The worst moment | An advertisement for 3 million people, within a few minutes |
| Login codes and order messages | must leave within a few seconds |
| Advertisements | some minutes later is fine |

Other companies do the real sending: Apple and Google for push, a mail company, an SMS company.

## What it promises

- When we said "accepted", the message is not lost, even if our servers restart.
- Mia does not get the same message twice, as far as we can prevent it.
- Mia can say "no advertisements", and we follow it. Messages about security are sent anyway.
- Nobody gets more than 5 advertisements per day.
- A team can look up what happened to its message.

Not part of the task: writing the texts, choosing the people for an advertisement, and an own mail server.

## How to use this case

First, take 30 minutes and [try it yourself](02-notification-system-review-and-practice.md). Then read [the design](01-notification-system-the-main-line-of-progressive-design.md) step by step.
