# Understanding Product Guarantees and Their Limits

A team builds a ticket shop on a managed database. The product page says "automatic failover" and "highly available". One night, a whole zone fails. After 40 seconds, everything works again, exactly as promised. The next morning, 300 customers call. They have a confirmation, and their tickets do not exist.

Nobody lied. The team had read a *name* and not a *guarantee*. The copy in the other zone was updated a little later than the primary, and that was written in the documentation. "Automatic failover" says that the database comes back. It does not say with which data.

## From a product name to a usage contract

A sentence with a product name cannot be checked:

> "We use a message broker, so no message can get lost."

Write down what you rely on, and what you do yourself:

> "The order and the event are saved in one transaction (outbox). The relay marks an event as sent only after three copies of the broker have saved it. Consumers apply each event number only once, so a repetition does no harm. An alarm rings if the oldest unsent event is older than one minute. Every night, we compare orders with parcels."

Now somebody can object, test it and find what is missing. The database saves a transaction completely or not at all. The broker keeps three copies. What belongs together, what happens with repetitions, and who gets an alarm is your work. **A product gives you a part of the promise. The rest is yours.**

## Questions to ask about a guarantee

Take one promise from the documentation: "Writes are durable." Ask six questions. The answers here are from the database in the story:

| Question | Answer in the documentation | What it means for the shop |
|---|---|---|
| **For what?** One row, one transaction, everything? | One transaction | An order and its seats can be saved together |
| **For which operation?** | Writes to the primary. Reads from a copy may be old | "My tickets" can miss a new ticket |
| **Against which failure?** | One server. For a lost zone, only with the option "wait for the second zone" | **This was the gap** |
| **With which settings?** | This option is off by default | Switch it on. Each write takes a few milliseconds longer |
| **What if the answer is lost?** | The write may have happened | Ask with the order number before you repeat it |
| **After a failover?** | Open connections break | The program must connect again |

The third and the fourth question find most surprises. The default setting is often the fast one, not the safe one.

And do not say "this database is CP". The same product can give different answers for different operations and settings.

## Which internals can remain a black box?

You do not have to know everything. A good test: **would another answer change my design?**

| Question | Would it change the design? |
|---|---|
| How does the broker elect a leader? | No. It is enough that it does |
| How long can it accept nothing while it elects one? | **Yes.** We need somewhere to keep the messages meanwhile |
| Is the order kept over the whole topic or only in one partition? | **Yes.** It decides the partition key |
| How large may one message be, and how many per second? | **Yes** |

## When you need to know more

Open the box in four situations:

- What you see does not fit the documentation.
- The slowest 1% or the bill is the main problem.
- Two products promise the same, and you must choose.
- The product itself is the task: "Design a message queue."

In an interview, name the product, say in one sentence which guarantee you need from it, and say what you do yourself. If the interviewer wants to go deeper, they will ask.
