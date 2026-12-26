# Component Selection

A small recipe site has one web server and one database. When somebody signs up, the server sends a welcome email. The email company needs two seconds to answer, so the new user looks at an empty screen for two seconds.

In the meeting, somebody says: "We need Kafka."

Do they?

## Start with the immediate problem

Say the problem in one sentence, without the name of any product: **the user waits for an email that could be sent later.**

Then look at solutions, and begin with the smallest:

| Solution | What is new |
|---|---|
| Save a row "email to send" in the database. A small program reads these rows every few seconds and sends the emails | One table and one program |
| Use a ready-made task queue | One more service to pay for and to watch |
| Run a Kafka cluster | Several machines, and somebody who understands them |

The site has 200 sign-ups a day. The first solution does it. The user no longer waits, and there is no new service to run.

When would the answer change? Write that down, too: "If we have more than a few hundred emails per second, or if five other programs need the same jobs, we look again." Now the decision has a reason, and also an end.

Do the same with a cache. If the pages are fast and the database is at 20% of what it can do, a cache makes nothing better. If one query is slow, try an [index](../../03-data-and-storage/04-index-and-query-path/README.md) first.

**Every component costs you something:** it must be paid, updated and watched, and one day it will fail. So ask of each one: what does the user see on the day it is down?

### Rent it or run it?

If you do need one, you can usually rent it from a cloud provider. The provider then does updates, backups and repairs. You pay more per month, and you must live with the limits of the provider.

Running it yourself looks cheaper, but count the people, too. For a small team, renting is nearly always right. Run it yourself only if you need something that nobody rents out.

## What does "success" prove?

The site has grown and now uses a task queue. The web server puts "send welcome email to Ana" into it, and the queue answers `OK`. What do we know now?

Only that the queue has the message. We do not know that a worker has read it, that the email company took it, or that Ana can read it.

So look at three layers, and do not mix them:

| Layer | In our example |
|---|---|
| What the product *can* do | "Messages can be stored on three machines" |
| What *you* switched on | You chose the cheap mode, with one machine |
| What the user gets | Ana receives one welcome email |

The product cannot promise the third layer. If a worker sends the email and crashes before it says "done", the queue gives the job to another worker, and Ana gets two. That is not a mistake of the queue. You must handle it. For example, send a number with each email, and ask the email company to ignore a number that it has seen.

This is a good way to talk about any component in an interview. Do not stop at "we use Redis". Say **what you rely on**, and **what you do if it does not hold**: "The cache may lose everything. Then we read from the database, but at most 500 reads at the same time."
