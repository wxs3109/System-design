# Event stream: progressive design

## A book that only grows

The simplest idea is a file. New messages are written **at the end**, and nothing is ever changed. Each message gets the next number:

```text
number:   0        1        2        3        4
message:  551 new  552 new  551 paid 553 new  551 sent
                            ↑                 ↑
                            statistics        mails
```

The mail service has read up to 4, and the statistics only up to 2. Nobody takes a message *out*. **Each reader remembers only its own number.** So 20 readers need one file and 20 numbers. A slow reader does not disturb a fast one. And if the statistics had a mistake yesterday, they set their number back and read everything again.

When may a message be deleted? Not when it was read, but when it is 7 days old. This is easy: the file is cut into pieces, and the oldest piece is thrown away.

It is also very fast. Writing at the end and reading in order are the two things that a disk does best.

## Many files, and what "in order" means

One file on one machine is not enough. Calculate:

```text
1 million × 1 KB = 1 GB per second
with 3 copies    = 3 GB per second
one machine      = 200 MB per second   → at least 15 machines, let us take 20
```

So cut it into many files, called **partitions**, for example 100. Each one has its own numbers 0, 1, 2, …

Now "in order" is a question. Message "551 paid" is in partition 7, and "551 sent" is in partition 32. The warehouse may read "sent" before "paid".

So the sender chooses the partition with the **key**: `hash("551") % 100`. All messages about order 551 are in the same partition, one after the other. Between two different orders, there is no order. Nobody needs it.

It also decides how many can work at the same time. The mail service has 10 programs, and each of them takes 10 partitions. With 100 partitions, more than 100 programs do not help. And later, one cannot simply make 200 partitions, because then `551` may go somewhere else. So begin with enough.

The weak point: if one customer makes half of all messages and you use the customer as the key, one partition gets half of everything.

## Never lost, but sometimes twice

**Saving.** Each partition has three copies on three machines. One of them is the leader. It gets the new message and gives it to the other two. When does it say "saved"?

If it says so at once and then breaks, the message is gone. So it waits until **two of the three** have it. If the leader breaks, one that has *all* saved messages becomes the new leader.

**Reading.** The mail service reads number 2, sends the mail, and writes down "I am at 2". If it breaks between the last two steps, it reads number 2 again after the restart. So a second mail goes out.

What if it writes down the number *first*? Then it can break before the mail is sent, and the mail never goes out. So:

| Order | If it breaks in between |
|---|---|
| Work first, then the number | The work is done twice |
| Number first, then the work | The work is never done |

Take the first one, and make sure that "twice" does no harm. For example, every message has its own ID, and whoever sends the mail sends only one for each ID. This is explained in [Idempotency](../../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md).

**One message that cannot be read.** Message 3 is broken. The program fails, starts again, reads 3, fails, … Everything behind it waits. So after three tries, put it into a separate place, tell somebody, and go on with 4.

What do we watch? **How far behind is each reader?** The newest number minus its own number. If this grows all the time, the reader is too slow. When its next message is 7 days old, it begins to lose messages.

### Say it in two minutes

> "It is a file that only grows. Each reader remembers its own number, so 20 readers need only one file. Messages go away after 7 days, not when they were read.
>
> For 1 GB per second with three copies, I need about 20 machines and cut the stream into 100 partitions. The key decides the partition. So everything about one order stays in order.
>
> 'Saved' means that two of three copies have it. A reader does the work first and then writes down its number. So it can happen twice, but it is never forgotten.
>
> I watch how far behind each reader is."
