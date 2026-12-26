# Three in the morning

It is 03:05. The website for the customers of the freezer company shows errors, one out of three requests. Omar is awake, more or less. What does he do first?

## First put it right, then understand it

Most programmers want to know *why*. It is interesting, and it can take two hours. In these two hours, the customers cannot work.

So first ask: **what gets the customers working again the fastest?** The cause can wait until tomorrow. There are not many possibilities, and they work without knowing the cause:

| What | When |
|---|---|
| **Go back to the old version** | There was a new version, or a changed setting, in the last hours. This is the case most often, so ask it first |
| **Switch a part off** | Only one function is broken, such as the export. Without it, the rest works |
| **Go to another place** | One data center has a problem, and the other one is fine |
| **Add machines, or let fewer people in** | There are too many requests |

At 02:50, there was a new version. Omar goes back to the old one. At 03:20, everything is fine. Before that, he quickly saves the logs, because he will need them tomorrow.

**Is it really over?** "The new version is gone" is not a proof. Look at the same number that made the phone ring: the errors are at 0.1% again, and have been for 15 minutes. And look at what was left lying around. Perhaps 40,000 messages are waiting in a queue, and they all come at once now.

**When does Omar call somebody else?** If he has no idea after 15 minutes. Or if it is large. Say this clearly in advance, because nobody likes to wake up others.

## Who does what

At 11:00 the next day, something bigger happens. Nothing works for any customer. After five minutes, there are 14 people in the call. All of them are looking at the same chart, two are restarting the same server, and nobody has told the customers anything.

So three roles are given out at once, even if there are only three people:

- **One leads.** She does not repair anything herself. She asks: "What do we know? Who does what? When do we talk again?" Nobody changes anything without telling her.
- **Some repair.**
- **One writes.** To the customers, every 30 minutes, also if there is nothing new: "We are working on it. The next message is at 12:00."

How large is it? Agree on it beforehand, in simple words. *Level 1:* most customers cannot work, so all of this happens, also at night. *Level 2:* a part does not work, so somebody looks at it at once. *Level 3:* annoying, so tomorrow.

And for the things that happen again and again, there is a page with instructions, a **runbook**. It is in the alarm itself, as a link. It is written for somebody who is tired and does not know the system:

> **Queue is too long.** 1. Open this chart. 2. Is the line of the "readers" at 0? Then press *restart* here. 3. After 5 minutes, the queue must get shorter. 4. If not, call Ida.

If a step always is the same, let a program do it. Then nobody has to wake up.
