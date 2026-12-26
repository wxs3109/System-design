# Reliable Event Publishing

Somebody adopts Bruno, a dog from an animal shelter. The shelter's program saves "Bruno is adopted". Three other programs must hear about it: the website takes his photo down, the vet prepares his papers, and the bookkeeping expects a fee.

An [earlier lesson](../../02-core-concepts/05-synchronous-asynchronous-and-event-driven-architecture/03-reliable-delivery-success-boundary-and-consistency.md#transactional-outbox) shows why "save, then send a message" can lose the message, and why the **outbox** solves this. Now we follow Bruno's message all the way, and look at what you need around it.

## Commit, publish and consume

1. The **shelter's program** saves two things in one transaction: Bruno is "adopted", and event e7 is in the outbox table.
2. The **relay**, a small program, reads e7 from the outbox and sends it. When the broker says "I have it", the relay marks e7 as sent.
3. The **broker** works as [pub/sub](../../04-Infrastructure-Components/06-task-queues-and-pub-sub/README.md). It keeps one copy each for the website, the vet and the bookkeeping.
4. The **vet's program** makes the papers and saves them with the number e7. Then it says "done".

Now stop it at each place:

| It stops | What is left | What happens then |
|---|---|---|
| In 1 | Nothing. Bruno is not adopted, and there is no event | The employee clicks again |
| Between 1 and 2 | e7 is in the outbox | After a restart, the relay sends it |
| In 2, after sending, before marking | e7 still looks unsent | The relay sends it **again** |
| In 4, after saving, before "done" | The broker does not know that it is done | The broker brings it **again** |

So the event is not lost, but it can come twice. That is why the vet's program saves the number e7 together with the papers. If e7 comes again, it finds the number and does nothing.

What does the employee know when the page says "saved"? That the adoption is saved. *Not* that the photo is gone. That takes a few seconds more.

## Event identity and relay design

This is Bruno's event:

```json
{
  "event_id": "e7",
  "type": "DogAdopted",
  "dog_id": "bruno-12",
  "version": 4,
  "time": "2026-03-14T10:05:00Z"
}
```

Three things in it are worth a closer look:

- **`event_id`** stays the same when the event is sent again. Otherwise, nobody can see that it is a repeat.
- **`type`** says what *happened*. "DogChanged" would be worse, because then each receiver has to find out what changed.
- **`version`** says that this is the fourth change to Bruno. The next day, the family brings him back, and this is version 5, "DogReturned". If 5 arrives before 4, the website must not take the photo down. It already knows version 5, so it ignores version 4.

The name and address of the family are *not* in the event. Otherwise, three programs would have a copy. If the vet needs the address, the vet asks the shelter.

### How does the relay find new events?

| Way | Good | Not so good |
|---|---|---|
| Look into the outbox every second | Simple | Up to a second late, and it asks the database all the time |
| Read the change log of the database itself. This is **change data capture**, or CDC | Fast, and no extra queries | One more system that you must run |

Begin with the first. And delete old events that are sent, or the table grows for ever.

## Reconciliation: is anything missing?

The vet's program gets a small mistake: it reads events about cats, does nothing, and says "done".

Now look at the chain. The relay has sent everything. In the broker, nothing is waiting. There is no error. Every light is green, and 30 cats have no papers.

No part of the chain can see this. You must **compare the two ends**. Every night, a program asks the shelter: "Which animals were adopted yesterday?" It asks the vet: "Which animals have new papers?" Then it compares the two lists, animal by animal. Comparing only the totals is not enough, because one missing cat and one double dog give the same total.

The repair is easy: correct the program, and send the events of these 30 cats again, with their old numbers. The vet never saved these numbers, so now the papers are made. The website and the bookkeeping know the numbers and do nothing.

During the day, watch one more thing: the **age of the oldest event that is not sent yet**. If it is ten minutes old, look at the relay first.

### When you do not need all this

If the papers are in the *same* database as the dogs, save both in one transaction. And if it is early enough to make the papers every night, a nightly program is much simpler.
