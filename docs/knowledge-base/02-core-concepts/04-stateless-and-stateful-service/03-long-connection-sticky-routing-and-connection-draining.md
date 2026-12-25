# Long-Lived Connections, Sticky Routing and Connection Draining

In a chat app each phone keeps a connection open, so that messages arrive at once. Ana's phone is connected to gateway 3. This connection cannot be moved to a database or to another server. So a chat gateway can never be fully stateless.

The rule for this lesson: **keep the connection local, store the messages durably, and let the phone catch up after a break.**

## When is Sticky Routing needed?

Two questions are easy to mix up:

- **Ana's phone sends something.** It uses its open connection. That already ends at gateway 3, so there is nothing to route.
- **Ben writes to Ana.** His message arrives at gateway 1. How does gateway 1 find out that Ana is on gateway 3? *Here* you need a way to find the owner.

The same need appears when one worker holds data in memory for certain keys. Ordinary HTTP requests do not need it. If you use it anyway, some servers get more work than others, and each restart hurts certain users.

## Routing methods and choices

For chat, look the owner up in a directory: "Ana → gateway 3". The entry may be old, and then the push does not reach her. So the phone also asks from time to time: "Is there anything after my last number?"

You could also compute the gateway: `hash(user) mod 10`. But with 11 instead of 10 gateways, the result changes for about 10 of 11 users, although their connections stay where they are. With [consistent hashing](../08-partition-sharding-and-hotspot/02-shard-key-and-routing-strategy.md), only about 1 of 11 moves.

## Reconnecting and replaying missed messages

Ana goes through a tunnel. Each chat numbers its saved messages 1, 2, 3, without gaps. Her connection breaks after message 41. While she is away, messages 42 to 44 are saved:

| Step | What happens |
|---|---|
| 1 | Ana's phone connects again, now to gateway 7 |
| 2 | It says: "In this chat I have everything up to 41" |
| 3 | Gateway 7 signs up for new messages of this chat. When that is active, it reads everything after 41 from the message store: 42 to 44. |
| 4 | Meanwhile, message 45 comes in directly. Gateway 7 keeps it until 42 to 44 have been sent |
| 5 | A message may arrive twice. The phone recognizes its number and ignores the second one |

The order in step 3 matters. If gateway 7 read first and signed up afterwards, a message written in between would be missing from both.

"Everything up to 41" also means *without a gap*. If the phone has 40 and 42, it may only say 40. Otherwise nobody ever sends 41 again. And if a number is missing in what arrives, it asks for that one before it moves on.

Gateway 7 needed nothing from gateway 3. That works only because messages were stored *before* they were sent, and because the phone, not the gateway, knows how far it is.

## Draining connections before deployment or scale-in

Gateway 3 needs an update and has 60,000 connections. If you simply stop it, 60,000 phones reconnect within seconds. The sign-in service handles 1,000 per second, so it needs at least a minute for all of them, and all other users feel it too.

Instead, **drain** the gateway:

1. Send no new connections to it.
2. Ask the phones to reconnect, each at a random time within the next five minutes. That makes $60{,}000/300=200$ per second on average.
3. After a fixed time, for example six minutes, close what is left and stop.

Step 3 matters. Some phones never react, and one of them must not block the update for ever.

A crash gives no warning, so the phones must spread their attempts themselves: wait a random time, and wait longer after each failure.

## Case: Chat System

Put the pieces together, and ask for each one what a crash of the gateway costs:

| State | Where | After a crash |
|---|---|---|
| Open connection | Gateway | The phone connects to another one |
| "Ana is on gateway 3" | Directory with expiry | Expires, or is overwritten |
| Messages and their numbers | Message store | Nothing is lost |
| "I have everything up to 41" | Ana's phone | Nothing is lost |

The gateway holds a lot of state but no *facts*. That is why it can be replaced. See [Chat System](../../06-case-design/02-specific-application-system/04-chat-system/README.md).
