# Case Design

You know the parts now: caches, queues, copies, indexes. A **case** puts them together: "Design a chat." This is also what an interviewer asks. There are 32 cases here, and you do not need all of them.

## Where to begin

**These ten are worth 20 or 30 minutes of your own work.** Do them in this order. Each one adds something new.

| | Case | What is new in it |
|---|---|---|
| 1 | [URL shortener](02-specific-application-system/01-url-shortener/README.md) | The smallest complete design |
| 2 | [Rate limiter](01-common-basic-system/04-rate-limiter/README.md) | Many machines count together |
| 3 | [Ticket booking](02-specific-application-system/08-ticket-booking/README.md) | Two people want the same thing |
| 4 | [News feed](02-specific-application-system/03-news-feed/README.md) | Prepare the answer, or calculate it later |
| 5 | [Chat](02-specific-application-system/04-chat-system/README.md) | Open connections, and nothing gets lost |
| 6 | [Notification](01-common-basic-system/07-notification-system/README.md) | A queue, and companies that you do not control |
| 7 | [Job scheduler](01-common-basic-system/06-job-scheduler/README.md) | Work goes on when a machine breaks |
| 8 | [Payment](02-specific-application-system/09-payment-processing/README.md) | No answer is not a "no" |
| 9 | [File sync](02-specific-application-system/07-file-sync/README.md) | Large files, and two changes at once |
| 10 | [Key-value store](01-common-basic-system/12-key-value-store/README.md) | How a database works inside |

**Twelve cases have only one or two hard ideas.** Read their three pages when you have time: [basic systems](01-common-basic-system/README.md), [applications](02-specific-application-system/README.md), [a platform](03-platform-system/README.md).

**Ten more are one page each.** They are for reading, not for practicing.

## Build the design one pressure at a time

Do not begin with a big picture of twenty boxes. Begin with the smallest thing that works, and look for what breaks first. Take the ticket booking:

1. **What must it do, and how much?** 50,000 seats, a million people at 10:00. A seat is never sold twice.
2. **The smallest system.** One program and one database. Go with one person from the click to the ticket.
3. **What breaks first?** Two people take the same seat. So repair this, and only this: the database gives a seat only if it is free.
4. **What breaks next?** A million people press "reload". So there is a waiting room.
5. **And if something fails?** The payment gives no answer. What does the customer see? May he try again?

Each new part answers a problem that you have just named. If you cannot say which one, leave the part out.

The order is important, too. If a seat can be sold twice, more machines only sell it twice more quickly. First correct, then fast.

## What a complete design explains

At the end of an interview, you should have said this:

| | Example: ticket booking |
|---|---|
| What must never happen | A seat is sold twice |
| The way of one request | Click → waiting room → hold the seat → pay → ticket |
| One number that decided something | A million people for 50,000 seats, so a waiting room |
| Two failures, and what the user sees | No answer from the payment: "We are checking" |
| One thing that you decided against | Locking the seat for as long as the page is open |
| The price | Some seats are held and then not bought |

You do not need more. A design with fewer parts that you can explain is better than one with many that you cannot.

**How to know that you are finished with a case:** close the page, take an empty piece of paper, and say the design in two minutes. If you get stuck, read only the page where you got stuck. Try it again after a week.
