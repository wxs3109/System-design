# Notification System: progressive design

We follow one message to Mia: "Your shoes are on the way."

## One message from start to end

The order team could call the mail company directly. Then the order waits until the mail company answers, and if it is down for ten minutes, the mail is lost. So the order team only tells us, and we do the rest:

```text
POST /messages   {"key": "order-551-shipped", "user": "mia", "kind": "order",
                  "template": "shipped", "values": {"order": 551}}
→ 202  message 9001
```

`202` means: "We have it, and we will take care of it." So we may say it only after the message is **saved**.

Mia wants order messages as email and as push, and she has a phone and a tablet. One message becomes three **deliveries**:

| delivery | message | way | to | status |
|---|---|---|---|---|
| 1 | 9001 | email | mia@example.com | `WAITING` |
| 2 | 9001 | push | phone | `WAITING` |
| 3 | 9001 | push | tablet | `WAITING` |

Each of them has its own story. The mail can arrive while the push to the tablet fails. So each one has its own row and is tried again alone.

```mermaid
flowchart LR
    T["Order team"] -->|"POST, 202"| A["API"]
    A --> D[("messages, deliveries")]
    A --> Q["Queues"]
    Q --> S["Senders"]
    S --> M["Mail company"]
    S --> P["Apple, Google"]
    S --> X["SMS company"]
    S -->|"sent"| D
```

How do the deliveries get from the table into the queue without losing any? With an [outbox](../../../05-general-design-patterns/03-reliable-event-publishing-path/README.md): the rows and the note "put them into the queue" are saved together.

And the numbers? 16 million per day are only 185 per second on average. That is easy. The hard part is the advertisement: 3 million in five minutes are **10,000 per second**.

## A login code must not wait

At 12:00, the marketing team sends the advertisement for boots to 3 million people. At 12:00:05, Mia wants to log in and waits for her code. The code is in the queue, behind 3 million advertisements. We send 10,000 per second, so she waits five minutes. After one minute, she gives up.

A queue has no idea what is urgent. So we take **three queues, each with its own senders**:

| Queue | For example | Should leave |
|---|---|---|
| security | login code | within 2 seconds |
| order | shoes on the way | within 10 seconds |
| advertisement | boots | within an hour |

Now 3 million advertisements only slow down other advertisements.

There is one more place where they meet: the SMS company allows us 500 messages per second. If advertisements take all 500, the code waits *there*. So keep some of it free: advertisements get at most 400 per second, and 100 are always there for the others.

### Three million people in one request

The marketing team does not send 3 million requests. It sends one: "template boots, to group 12". If our server makes 3 million rows in one go and dies in the middle, nobody knows who is missing.

So cut the work into pieces. A first program makes 3,000 small jobs, "group 12, people 1 to 1,000", "1,001 to 2,000", and so on. Each job makes 1,000 deliveries. If one of them dies, only this job starts again. The deliveries that are already there are not made twice, because `(message, person, way, device)` can exist only once.

## Not twice, and not lost

Mia should get the mail once. There are three places where it can become two.

**1. The order team asks twice.** Our answer `202` got lost, and the team sends the request again. It has the same key, `order-551-shipped`. The key is unique in our table. So we find message 9001 and give the same answer.

**2. Two senders take the same delivery.** The queue may bring a message twice. So a sender first changes the row:

```sql
UPDATE deliveries SET status = 'SENDING' WHERE id = 1 AND status = 'WAITING';
```

Only one of them changes a row. The other one stops.

**3. The mail company does not answer.** The sender called it, and then the network broke. Did the mail go out? We cannot know.

- Many companies accept our own number with each call and recognize a repeat. Then simply try again with the same number.
- If not, we have to choose. For a **login code**, send again: two codes are better than none. For an **advertisement**, do not send again: nobody misses it.

This is an honest answer in an interview. "Exactly once" is not possible if the other side does not help. But we can decide for each kind which mistake is better.

And if a sender dies after `SENDING`? Then the row stays there. After two minutes, another program finds it, and it is the same case as number 3.

## May we send this?

On Monday, Mia says "no more advertisements". On Tuesday at 12:00, an advertisement is accepted. When do we look at her choice?

If we look when the message is *accepted*, an advertisement that waits in the queue for an hour does not know what she chose in this hour. So look **directly before sending**. Then the row gets the status `SKIPPED: no advertisements`, and the marketing team can see why.

Three questions are asked at this moment:

1. **Does she want it?** For each kind and each way: order messages as push yes, as SMS no. Security messages do not ask.
2. **Is it night?** Between 22:00 and 08:00 *at her place*, advertisements wait until the morning. Login codes do not.
3. **Did she already get five today?**

The third one is harder than it looks. Two senders have two advertisements for Mia. Both read "4 today", both send, and now she has six. So take a place first, in one step:

```sql
UPDATE counts SET used = used + 1
WHERE user = 'mia' AND kind = 'advertisement' AND day = '2026-03-10' AND used < 5;
```

One row changed: there was a place, so send. No row: skip it. If the sending fails and we try again, do not take a second place. The delivery already has one.

## When the mail company has a problem

| What the company says | What we do |
|---|---|
| "Too many, wait 30 seconds" | Wait 30 seconds. All senders slow down, not only this one |
| "Error on our side, not sent" | Try again after 1, 5 and 30 minutes, with a little chance in the times, so that not all come back together |
| No answer | We do not know if it was sent. This is number 3 [above](#not-twice-and-not-lost) |
| "This address does not exist" | Stop. Mark the address, so that nobody uses it again |
| "This device token is no longer valid" | Mia has a new phone or installed the app again. Delete the token. The app gives us a new one |

The last two are important. If you send again and again to addresses that do not exist, mail companies think that you send spam. Then your good mails arrive in the wrong folder, too.

**The company is down for an hour.** Order mails can wait in the queue. A login code cannot: after five minutes it is useless. So each message has an end time. After it, nobody sends it.

For SMS codes, we have a **second company**. When the first one fails for most calls, we use the second one. This costs money: a second contract, and a little traffic every day, to be sure that it works. For advertisements, it is not worth it.

## Did it arrive, and the whole picture

"Sent" and "arrived" are not the same. The mail company answers "I have it", and seconds or hours later it calls us back: "arrived", or "the mailbox is full". So a delivery goes this way:

```text
WAITING → SENDING → SENT → ARRIVED
                         → FAILED
                 → SKIPPED (she does not want it)
```

These calls can come twice or in the wrong order. "Arrived" can even come before we have written "sent". So a status only moves **forward**: after `ARRIVED`, a late `SENT` changes nothing.

Now a team can ask "What happened to `order-551-shipped`?" and sees three rows.

What do we watch? How old is the oldest message in each queue. If the security queue has one that is ten seconds old, somebody must get up. In the advertisement queue, ten minutes are normal.

### Say it in two minutes

> "The teams give us a message with a key. We save it, answer 202, and make one delivery for each way and each device. Senders take the deliveries from queues and call the mail, SMS or push company.
>
> The average is small, but an advertisement goes to 3 million people. So security, order and advertisement messages have their own queues and their own senders. A big group is cut into jobs of 1,000 people.
>
> The key stops double requests, and one update decides which sender may send. If a company does not answer, we cannot know. Then a login code is sent again, and an advertisement is not.
>
> Directly before sending, we check what the user wants, the night, and the limit of five per day.
>
> The price: there are more parts than with a direct call, and a message is a little later. But an outage of the mail company does not stop the shop."
