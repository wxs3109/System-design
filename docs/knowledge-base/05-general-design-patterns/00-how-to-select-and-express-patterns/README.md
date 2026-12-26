# Choosing and Explaining Design Patterns

A museum sells tickets on its website. After the payment, the visitor gets the ticket by email. The program does everything in one go:

```text
take the money → save the ticket → ask the email company to send it → show "thank you"
```

Normally, this takes one second. Last Saturday, the email company was slow and needed 30 seconds. The visitors looked at an empty page and thought that it had failed. 200 of them bought a second ticket.

A **design pattern** is a known way to put parts together for a problem that comes up again and again. This stage has ten of them. But first: how do you choose one, and how do you talk about it?

## Begin with the simple solution

Many people begin with the product: "I would use Kafka here." Then the interviewer asks "Why?", and it gets difficult.

Go the other way. Say **what hurts**, with a number: "The visitor waits up to 30 seconds for an email that could also come later." Then try the simplest idea, and go on only if it is not enough:

| Idea | Is it enough? |
|---|---|
| Wait at most 2 seconds for the email company | The page is fast. But if the company is slow, some visitors never get an email |
| Show the ticket on the "thank you" page, too | A good idea. But many people close the page and look for the email later |
| Save a note "email for ticket 88 is open" together with the ticket. A small program sends all open emails every few seconds | Yes |

The third idea needs one more table and one small program. It needs no Kafka and no new database.

Also say when you would think again: "If one program can no longer send all the emails, I will run several of them." This shows that you know the next step, and that you do not need it today.

## Follow one ticket

Now test your idea. Follow **one** ticket through it, three times.

**First: all goes well.**

1. Save order 88: "waiting for the payment".
2. Take the money.
3. In one transaction, save ticket 88 and the note "email open".
4. Show "thank you", one second after the click.
5. The small program sends the email and writes "sent".

**Second: it stops halfway.** Put your finger between two steps and ask: what is left if the program stops *here*?

**Third: somebody repairs it.** For each place, say who does it and how:

| It stops | What is left | Who repairs it |
|---|---|---|
| Between 2 and 3 | The money is taken, but there is no ticket | Every five minutes, a program looks for orders that still wait, and asks the payment company |
| Between 3 and 4 | The ticket exists, but the visitor does not know | The page asks again: "Is there a ticket for order 88?" |
| Between 4 and 5 | The note is still open | The small program finds it in the next round |
| In 5, after sending, before writing "sent" | The email is sent, but the note is open | Nobody. The visitor gets the email twice, and that is fine |

Look at the first and the last line. Money without a ticket is bad, and two emails are not. You do not have to repair everything. You have to know **what must never happen**.

## Say it in two minutes

In an interview, you can put all this into a short talk:

> "Today, the visitor waits for the email company. On Saturday, this took 30 seconds, and 200 people bought twice.
>
> A shorter timeout alone would lose emails. So I save the ticket and a note 'email open' in one transaction, and answer at once. A small program sends the open emails.
>
> The worst place to stop is after the payment and before the ticket. So I save the order first, and a program checks orders that wait too long. An email may be sent twice. I accept that.
>
> The price is one more table and one more program to watch. If one program cannot send all the emails, I will run more of them."

It has five parts. You can use them for every pattern in this stage:

| Part | Here |
|---|---|
| What hurts, with a number | 30 seconds, 200 double tickets |
| Why the simplest idea is not enough | A short timeout loses emails |
| The normal way, and when the user gets the answer | After the ticket and the note are saved |
| The worst place to stop, and the repair | Between the payment and the ticket |
| The price, and when you would change it | One more program. Later, several of them |

Now try it with a [case](../../06-case-design/README.md) of your choice.
