# Design an event stream

The order service of a shop says: "order 551 was paid". The mail service, the warehouse and the statistics all want to know it. Build the system in the middle: it takes such messages, keeps them, and gives them to everybody who asks. (A well-known system of this kind is Kafka.)

You know from [stage 4](../../../04-Infrastructure-Components/07-event-streaming-platforms/README.md) how to *use* one. Here you look inside.

## The numbers

| | |
|---|---|
| New messages | 1 million per second, 1 KB each |
| Kept for | 7 days |
| Different readers | 20 |
| One machine | can write about 200 MB per second |

## What it promises

- After "saved", a message is not lost when one machine breaks.
- The messages about *one* order come in the right order.
- A reader that was away goes on where it stopped, if its next message is not older than 7 days.
- A message may come twice. It never gets lost silently.

Take 20 minutes before you read [the design](01-event-stream-progressive-design-mainline.md), and answer these questions on paper:

- 20 readers read the same message. When may you delete it?
- How many machines do you need for 1 GB per second, with three copies?
- A reader breaks after it did the work, but before it said so. What happens?
