# Ticket Booking: Progressive Design Mainline

We follow Leo, who wants seat 14-C.

## One seat, one buyer

Think of a small theater first. Leo looks at the map, chooses 14-C, pays, and has his ticket. He needs three requests:

```text
GET  /events/5/seats              → which seats are free
POST /orders    {"seats": ["14-C"]}  → order 881, "you have until 10:15"
POST /orders/881/pay              → "your ticket"
```

And we need two tables:

| seat | status | order |
|---|---|---|
| 14-B | `SOLD` | 640 |
| 14-C | `HELD` | 881 |
| 14-D | `FREE` | |

| order | who | status | until |
|---|---|---|---|
| 881 | leo | `HELD` | 10:15 |

Now look at the numbers, because they are surprising. Selling 50,000 seats is **very little work** for a database. If each order has 2.5 tickets, there are only 20,000 orders. One database could do that in minutes.

So it is not the selling that is hard. Two other things are hard: many people want the *same* seat, and ten million people *look*. We keep one database for the concert, and solve these two one after the other.

## Two people, one seat

Leo and Mia both see 14-C as free. Both click at the same moment. A simple program does this:

```text
Leo's request:  read 14-C → FREE          write 14-C = HELD by 881
Mia's request:          read 14-C → FREE          write 14-C = HELD by 882
```

Both think that they have it. Between reading and writing, the other one came in.

So do not read first. Do both in one step, and let the database decide:

```sql
UPDATE seats SET status = 'HELD', "order" = 881
WHERE event = 5 AND seat = '14-C' AND status = 'FREE';
```

The database changes a row for one request at a time. Leo's request changes **1 row**: he has the seat. Mia's request comes a moment later, the seat is not free any more, and it changes **0 rows**. She sees: "Sorry, somebody was faster."

This one line keeps our most important promise. Whatever goes wrong in other places, a seat cannot go to two orders.

**Four seats together.** Leo wants 14-C to 14-F. Put the four updates into one transaction. If one of them changes 0 rows, take everything back. He gets all four or none.

**At most six for each account.** Leo could open three windows and take six seats in each. The same trick helps. Keep one row for each account, and change it in the same transaction:

```sql
UPDATE counts SET n = n + 4 WHERE event = 5 AND who = 'leo' AND n + 4 <= 6;
```

## Ten minutes to pay

Leo has order 881 until 10:15. Then his phone rings, and he forgets the ticket. Somebody must free the seat.

A program looks every few seconds for orders whose time is over. For each of them, it does three things in one transaction:

1. The order goes from `HELD` to `EXPIRED`.
2. Its seats go back to `FREE`.
3. Leo's count goes down again.

If this program stops for five minutes, seats stay blocked for five minutes longer. That is a pity, but nothing is sold twice. So the mistake is on the safe side.

How long should the time be? With one minute, people cannot find their credit card. With an hour, the seats of all the people who changed their mind are blocked, and others see "sold out". Ten minutes is a choice, not a law.

## When the payment comes too late

Leo pays at 10:14:50. The payment company needs a while. At 10:15:05, our program sees that the time is over and frees the seat. At 10:15:20, the company says: "Paid." And now?

Two programs want to change order 881. The payment wants `HELD → PAID`, the cleaning program wants `HELD → EXPIRED`. We already know how to decide this:

```sql
UPDATE orders SET status = 'PAID' WHERE id = 881 AND status = 'HELD' AND now() < until;
```

- **1 row:** he was in time. In the same transaction, his seats become `SOLD`.
- **0 rows:** look at the order. If it is already `PAID`, the company told us twice, and there is nothing to do. Otherwise he was too late, and perhaps Mia has the seat. So Leo gets **his money back**, and a mail that explains it.

```mermaid
stateDiagram-v2
    HELD --> PAID: payment arrived in time
    HELD --> EXPIRED: ten minutes over
    EXPIRED --> REFUNDED: payment arrived too late
```

To make this rare, we can be a little kind: we show Leo ten minutes, and write eleven into the table.

**The company says nothing at all.** Did Leo pay or not? We cannot guess. So we ask the company: "What happened to the payment for order 881?" And we ask again until there is an answer. If we send the payment a second time, it has the same number, `881`, so the company does not take the money twice. This is explained more slowly in the [payment case](../09-payment-processing/README.md).

## Ten million people at once

Ten million people press "reload". The database that sells 20,000 orders would be dead in a second. There are two different kinds of work here.

### Looking at the map

Everybody wants to know which seats are free. Do not ask the database each time. One program makes the map **once per second** and puts it into a cache. All people get this copy.

So the map can be one second old. Mia clicks on a seat that has just gone. Then the update says "0 rows", and she takes another one. The map is only a help. **The database decides.**

### Letting people in slowly

There are 200 people for each seat. It makes no sense to let them all into the shop. They would fight for the seats, and most of them would see errors. So put a **waiting room** before the shop.

- Before 10:00, everybody who comes gets a ticket for the waiting room.
- At 10:00, we mix them and give each one a random place. So it does not help to have the fastest internet.
- We let in 2,000 people per minute. The others see: "There are 312,000 people before you."

Why 2,000? A person needs about five minutes to choose and pay. So about 2,000 × 5 = **10,000 people** are in the shop at the same time, and we know from tests that the shop can do that. If the shop gets slow, we let in fewer.

The waiting page itself is easy. It is the same page for everybody, and so is the answer to the question "Up to which place may people come in?" So a [CDN](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md) can answer all of them.

When someone's turn comes, they get a signed pass. With it, they can choose seats for 15 minutes. Without it, the shop holds no seat for anybody. Otherwise people would just go around the waiting room. Once Leo has his order, he gets his full ten minutes to pay.

## The whole picture, and what can break

```mermaid
flowchart LR
    P["10 million people"] --> W["Waiting room<br/>(CDN)"]
    W -->|"2,000 per minute, with a pass"| S["Shop"]
    S -->|"look"| C["Map in the cache"]
    S -->|"hold, sell"| D[("Seats and orders")]
    S --> Z["Payment company"]
    X["Cleaning program"] --> D
    D -->|"once per second"| C
```

Each concert is in one database. Another concert can be in another one, because nobody buys a seat in both with one order.

| What breaks | What happens |
|---|---|
| The cache with the map | Show the last map for some more seconds. The database still decides |
| The payment company | Stop letting people in. Give those who are paying more time |
| The database | Its copy takes over. Until then, nobody can buy. It must be a copy that has *every* sold seat, even if writing is a little slower |
| The waiting room | Close the door. The shop stays alive |

### Say it in two minutes

> "The main promise is that no seat is sold twice. One update with a condition does that: from free to held. If it changes no row, somebody was faster.
>
> A hold lasts ten minutes. A cleaning program frees old ones. When a payment arrives, the order goes from held to paid, with the same kind of update. If the order is already expired, the customer gets the money back.
>
> The selling itself is small, only about 20,000 orders. The problem is ten million people who look. The seat map comes from a cache and may be one second old. Before the shop there is a waiting room with random places. It lets in only as many people as the shop can handle.
>
> The price: people wait, and the map is sometimes a little wrong. The database decides."
