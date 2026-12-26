# Design Chat System

Ana writes to Ben: "Dinner at 7?" Ben sees it on his phone almost at once, and later also on his laptop. Then both write in the group "Family", with three other people.

Build the system behind such a chat app.

## The numbers

| | |
|---|---|
| People who use it on one day | 200 million |
| Messages per person and day | 40 |
| Connected at the same time | about 60 million devices |
| Group size | at most 100 people |
| Speed | 99% within a few hundred milliseconds, if the other person is connected |

## What it promises

- When the app shows "sent", the message is saved and will not be lost.
- Nobody sees a message twice.
- All people in a chat see the messages in the same order.
- Ben has several devices, and all of them show the same.
- Old messages stay. Ben can read them on a new phone.
- We show who is online. This may be a minute old.

Not part of the task: calls with voice or video, searching in messages, and channels with millions of readers.

## How to use this case

First, take 30 minutes and [try it yourself](02-chat-system-review-and-practice.md). Then read [the design](01-chat-system-the-main-line-of-progressive-design.md) step by step.
