# Identifying State and Its Owner

A food delivery app runs on several servers. At noon, server 3 loses power and never comes back. What is gone?

That question finds the **state**: everything that a server remembers from one request to the next. If nothing important is gone, any other server can continue, and the service is called **stateless**. The system still has state. It is only kept somewhere else.

## What can disappear with an instance?

| Only in the memory of server 3 | If it is lost | So keep it |
|---|---|---|
| Copy of a menu | The next read is slower | In memory. Read it again |
| Open connection to a courier's phone | The phone must connect again | In memory. Nothing else is possible |
| "Ana is signed in" | Ana must sign in again | In a shared store, if that annoys users |
| "Orders 1 to 500 are included in today's sales total" | Orders are counted twice or not at all | In the database, in one transaction with the new total |
| "Server 3 assigns the couriers" | Nobody does it, or two servers do | In a coordination service |
| Ana's paid order | **Money and food are lost** | In the database, *before* the app says "paid" |

Read the table from the top: the loss gets worse. The first two rows cost some time. The last three break the business. So "is it stateless?" is not the real question. Ask what is lost, and who has the only copy.

## Assign an authority to each fact

Each fact needs exactly one owner, the **authority**. The other copies are derived from it.

| Data | Authority | Can it be rebuilt? |
|---|---|---|
| Order and its status | Order database | No. Back it up |
| Restaurant's list of open orders | Derived from the orders | Yes |
| Search index of restaurants | Derived from restaurant data | Yes |

This order also tells you what to restore first after a disaster: the authorities, then the rest. It does not work the other way. The list of open orders cannot give you back the orders that are already finished.

## When to externalize state

"Move everything to a shared store" is too simple. Each read then costs a network round trip, and the store becomes one more thing that can fail.

- **Move it out** if it must survive a restart, must be unique, or is needed by several servers.
- **Keep it local** if it belongs to one connection or one request, or can be read again.
- **Keep it local, with a log,** if it changes thousands of times per second. A server that counts events in memory can write the events to a durable log. A new server reads the log and gets the same counts.

## Define the state lifecycle

Ana's sign-in lasts 30 minutes. "Use an expiry of 30 minutes" leaves questions open:

| Moment | Question |
|---|---|
| Creation | When is it saved, before or after the answer? |
| Change | Does each click extend the 30 minutes? |
| End | Ana signs out on her phone. When does her laptop notice? |
| Failure | The session store is down. Do we let her in? |

Ask the same four questions for every piece of state that you move out.

## Operations and attempts

Work in progress is state too, and the most dangerous kind. A server is creating the monthly invoice for a restaurant, and then it stops answering. Has it crashed? Has it finished? Nobody knows, so a second server starts the same work.

Keep two things apart. The **operation** is what the business wants: one invoice for May. An **attempt** is one try. An operation can have many attempts, but only one result.

So each attempt gets a higher number, the [fencing token](../03-cap-and-consistency-model/04-replication-quorum-and-conflict-handling.md#fencing-after-leader-election). The database saves only one result per invoice, and only from the latest attempt. If the first server wakes up and delivers late, nothing happens.
