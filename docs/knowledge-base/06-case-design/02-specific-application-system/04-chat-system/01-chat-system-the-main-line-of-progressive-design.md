# Chat System: progressive design

We follow one message, from Ana to Ben: "Dinner at 7?"

## One message from Ana to Ben

Start with one server and one database.

How does Ben's phone learn that there is a new message? It could ask every second, "Anything new?" With 60 million devices, that is 60 million questions per second, and nearly every answer is "no". So turn it around. Each app opens **one connection and keeps it open** (a WebSocket). Then the server can say something at any time.

```mermaid
sequenceDiagram
    participant A as Ana's phone
    participant S as Server
    participant D as Database
    participant B as Ben's phone
    A->>S: chat 77: "Dinner at 7?"
    S->>D: save it, number 42
    S->>A: saved, number 42
    S->>B: number 42: "Dinner at 7?"
```

First save, then answer, then send it to Ben. If the server dies after the answer, the message is in the database, and Ben gets it later.

A message is one row:

| chat | number | from | text | time |
|---|---|---|---|---|
| 77 | 41 | ana | I am hungry | 17:02:11 |
| 77 | 42 | ana | Dinner at 7? | 17:02:30 |

The key is `(chat, number)`. So "the newest 50 messages of chat 77" are 50 rows that lie next to each other.

Now the size. 200 million people × 40 messages are 8 billion per day, about **93,000 per second** on average, and perhaps 300,000 in the evening. With 300 bytes each, that is 2.4 TB per day. One database cannot do that. But every request is about one chat. So cut the data by `chat`: all messages of chat 77 are in one part.

## Finding Ben among 60 million connections

One server can hold perhaps 200,000 open connections. So we need 300 servers that only hold connections, and some more in case a few break. We call them **gateways**. Ana is connected to gateway 12, and Ben to gateway 250. How does the message get from one to the other?

Keep a list in memory, in a shared place: **which device is on which gateway**.

| device | gateway |
|---|---|
| ana-phone | 12 |
| ben-phone | 250 |
| ben-laptop | 31 |

```mermaid
flowchart LR
    A["Ana"] --> G12["Gateway 12"] --> C["Chat service"]
    C -->|"1. save"| D[("Messages")]
    C -->|"2. where is Ben?"| L["List of devices"]
    C -->|"3."| G250["Gateway 250"] --> P["Ben's phone"]
    C -->|"3."| G31["Gateway 31"] --> T["Ben's laptop"]
```

The gateways are kept simple: they hold connections and pass messages on. All the thinking is in the chat service, and we can change it without closing 60 million connections.

Can the list be wrong? Yes. Ben goes into a tunnel, and the list still says "gateway 250" for a minute. Then step 3 fails. That is not bad, because **the message is already saved**. The list only makes it fast. It never decides if a message exists.

## Everybody sees the same order

Ana writes "Dinner at 7?" At the same moment, Ben writes "Pizza?" Which one comes first?

It does not matter much. But it must be **the same for both**. If Ana's phone sorts by its own clock, and Ben's by his, they can see two different orders.

So the clocks do not decide. The chat does. Each chat has a counter, and each message gets the next number:

```sql
BEGIN;
UPDATE chats SET last = last + 1 WHERE chat = 77 RETURNING last;   -- gives 42
INSERT INTO messages VALUES (77, :last, 'ana', 'Dinner at 7?', now());
COMMIT;
```

The database lets only one of them change the row at a time. One message gets 42, the other gets 43, and all devices sort by this number.

Is one counter too slow? One counter for *all* chats would be: 300,000 changes per second on one row. But this is one counter **per chat**. In a group, there are perhaps five messages per second. That is easy.

Nobody needs an order between two different chats, so we do not pay for it.

## Nothing lost, nothing twice

Three things go wrong all the time with phones.

**Ana gets no answer.** She sent the message, and then the train went into a tunnel. Was it saved? Her app does not know, so it sends the message again. For this, the app gives each message its own ID before the first try, for example `ana-phone-881`. The database allows this ID only once in a chat. The second time, the server finds number 42 and answers "saved, number 42" again.

**Ben misses one.** His phone has shown everything up to 40. Now number 42 arrives. The app sees at once that 41 is missing, and asks: "Chat 77, please give me everything after 40."

**Ben was away for two hours.** The gateway could not reach him. When he connects again, the app has to know which chats have something new. So for each person, we keep a list of the chats:

| person | chat | newest number | read up to |
|---|---|---|---|
| ben | 77 | 42 | 40 |
| ben | 90 | 512 | 512 |

This is also the first screen of the app, with "2 new messages" at chat 77. The app compares the list with what it has, and gets what is missing.

Ben's laptop does exactly the same. **Each device remembers its own last number.** The server does not have to know what each device already has.

And if the app is closed? Then there is no connection. We send a short push message through Apple or Google: "New message from Ana". It is only a bell. The message itself comes from us, when Ben opens the app.

## A message to a group

Ana writes to "Family". Five people, about eight devices. The message is saved **once**, in chat 90. Then the work grows with the people:

- The list of each person gets the new number: 5 small changes.
- Each connected device gets the message: up to 8 sends.

With 100 people, it is 100 changes and perhaps 150 sends. That is fine, but Ana should not wait for it. So her "saved" comes directly after the message is saved. The rest goes through a [queue](../../../04-Infrastructure-Components/06-task-queues-and-pub-sub//README.md), and is done a moment later.

This is why the task says "at most 100". With a million readers, each message would mean a million sends. For that, you would not send. The readers would come and ask. That is another design, more like a [news feed](../03-news-feed/README.md).

### "Read by Ben"

If we save "read" for each message and each person, a group of 100 people makes 100 rows for one message. But people read from top to bottom. So one number is enough: **Ben has read up to 42**. All messages up to 42 are read. The number only goes up.

## Who is online, and the whole picture

Under Ben's name stands "online". Every app sends a short sign to its gateway every 30 seconds. If nothing comes for 60 seconds, the gateway closes the connection and takes the device out of the list. "Online" simply means: "One of his devices is in the list."

Should we tell all his 300 friends each time his phone loses the network? No, this would be far more work than the messages. Ana's app says **which people are on her screen**, and gets the changes only for them. "Online" may be a minute old. Nobody is hurt by that.

| What breaks | What happens |
|---|---|
| A gateway | 200,000 apps lose the connection. They wait a random time and connect to others. Nothing is lost |
| The list of devices | Messages are still saved. They arrive when the apps connect again and fill the list |
| One part of the message database | Its copy takes over. For some seconds, some chats cannot send. The app tries again with the same ID |

### Say it in two minutes

> "Each app keeps one connection open to a gateway. 60 million connections are about 300 gateways. A shared list says which device is on which gateway.
>
> A message first goes into the database and gets the next number of its chat. Only then does the sender see 'sent'. After that, we push it to the devices that are connected. All devices sort by the number, so the order is the same.
>
> If the sender gets no answer, the app sends again with the same ID, and it is saved only once. If a receiver was away, the app compares its last number and gets the rest. So a push can fail without any loss.
>
> The data is cut by chat. A group message is saved once and sent to each member, with a queue behind it. This is good up to some hundred people.
>
> The price: the gateways hold connections, so restarting them needs care, and 'online' can be a minute old."
