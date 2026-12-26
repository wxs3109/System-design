# Payment Processing: progressive design

We follow one payment: Mia pays 80 euros for a lamp from Tom's shop.

## One payment from start to end

First, the card number. We do not want it. Whoever saves card numbers has to protect them with great effort. So the field for the card number on our page belongs to the payment company. Mia types the number there. We only get a **token**, for example `tok_58`. It means "this card", and nobody else can use it.

Then the payment:

```mermaid
sequenceDiagram
    participant M as Mia's browser
    participant P as Our payment service
    participant D as Database
    participant C as Payment company
    M->>P: pay order 551, tok_58
    P->>D: payment 900, 80 euros, NEW
    P->>C: take 80 euros, number 900
    C->>P: done
    P->>D: PAID
    P->>M: paid
```

In the table, we have one row:

| payment | order | amount | status |
|---|---|---|---|
| 900 | 551 | 80.00 | `NEW` → `PAID` |

We write the row **before** we call the company. If our server dies in the middle, there is a trace: payment 900 was started, and somebody must look what happened.

120 payments per second are little for one database. So do not talk about cutting the data in the interview. Talk about what can go wrong.

One small thing: save the amount as **whole cents**, 8000. The usual numbers with a point in a program (`float`) make small mistakes, and after a million payments they add up.

## The answer does not come

Our service calls the company. Two seconds pass, five seconds, nothing. What happened?

1. The request never arrived. Mia has not paid.
2. The company took the 80 euros, and the *answer* got lost. Mia has paid.

From our side, both look the same. If we send it again, case 2 costs Mia 160 euros. If we say "failed", she tries again and pays 160 euros, too.

The help is the **number**. We send number 900 with the call, and the company promises: "For one number, we take the money only once. If it comes again, you get the old answer." So we simply send the same request again. In case 1, the money is taken now. In case 2, we only hear: "Done, some seconds ago." (More about this is in [Idempotency](../../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md).)

If there is still no answer, we tell Mia the truth: "**We are checking your payment.**" The status stays open. A program asks the company every minute, "What happened to 900?", until it knows.

**And Mia herself?** She sees nothing for three seconds and clicks "Pay" again. So the same problem is also between her browser and us. The same trick helps: there can be only one open or paid payment for order 551. The second click finds payment 900, and does not start a new one.

If her card was refused, she may try with another card. That is a new payment with a new number, 901.

## News that comes twice

Some answers do not come at once. The bank may ask Mia to confirm in her bank app. The company then tells us later, by calling our address: "900 is paid."

These calls have three bad habits:

- They come **twice**, because the company did not hear our "thank you".
- They come in the **wrong order**: first "paid", then "waiting for the customer".
- Anybody can send such a call to our address, also a thief.

So we do this with each call:

1. Check the **signature**. Without the right one, throw it away.
2. Change the status only **forward**:

```sql
UPDATE payments SET status = 'PAID'
WHERE id = 900 AND status IN ('NEW', 'WAITING');
```

The first call changes 1 row. In the same transaction, we write down the money (next page). The second call changes 0 rows, and nothing else happens. And a late "waiting for the customer" cannot turn `PAID` back.

3. Only then say "thank you". If we die before, the call comes again, and this does no harm.

What if the call never comes? Then our program, which asks every minute about open payments, finds out. So the calls make it fast, and the asking makes it safe.

## Who owns which money

Mia has paid 80 euros. Tom should get 76, and 4 are ours. We could have a table with "Tom: 1,204 euros" and add 76. But if Tom calls and says "That is wrong", we could not show how we came to this number.

So we keep a **book**, called a ledger. Each payment writes some lines, and they are never changed:

| payment | account | amount |
|---|---|---|
| 900 | money at the payment company | +80.00 |
| 900 | Tom | −76.00 |
| 900 | our fees | −4.00 |

Plus means "we have it". Minus means "it belongs to somebody". The lines of one payment **always add up to zero**. If they do not, we made a mistake, and the database does not accept them.

Now each number has a reason. Add up all of Tom's lines, and you get −1,204: so 1,204 euros belong to him. So that we do not have to add up 100,000 lines each time, we also keep his total. It is changed in the same transaction as the lines.

**Mia sends the lamp back.** Do not delete the lines. Write the opposite ones: −80, +76, +4. Now everything is zero again, and in ten years one can still see what happened.

The same is true for mistakes. Nobody may "just correct" a line. A person writes new lines that add up to zero, with their name and a reason.

## The payment company is down

At 18:00, the payment company answers nothing any more. Every minute, 7,000 people cannot pay. So we have a second company, B.

New payments go to B from now on. But be careful with the payments that are **open** at company A:

> Payment 900 went to A, and there was no answer. If we send it to B now, and A did take the money, Mia pays twice. B cannot know this. It has never heard of 900 at A.

So an open payment stays where it is. We ask A until we know. Mia sees "We are checking". Only when A says "I do not have it, and I will not do it", we may go to B with a new number.

This costs us some buyers. But a buyer who pays twice costs us more.

There is one more thing: the token `tok_58` belongs to A. B does not know it. For a person at the checkout, this is easy: B's own card field is shown. [The optional page](optional/optional-second-payment-company.md) says more about it.

## Comparing every night, and the whole picture

We did everything right, and still our book and the company's list can be different. Perhaps there is a mistake in our program, or in theirs. So every night we get their list of all payments and compare it line by line:

| Our book | Their list | What to do |
|---|---|---|
| 900: 80.00 | 900: 80.00 | Nothing |
| 901: waiting | 901: 25.00 paid | We missed the news. Write it down now |
| 902: 30.00 paid | not there | A person must look at it at once |
| 903: 45.00 | 903: 54.00 | A person must look at it at once |

This is not a sign of a bad design. It is part of every payment system. It also finds the mistakes that nobody has thought of.

| What breaks | What happens |
|---|---|
| Our service, in the middle of a payment | The row says `NEW`. A program asks the company with the same number |
| Our database | Its copy takes over. It must have **every** payment. So a payment is saved in two places before we call the company |
| The payment company | New payments go to B. Open ones wait |

### Say it in two minutes

> "The traffic is small, 120 per second at most, so one database is enough. The problem is to be right.
>
> We never see the card number, only a token. We save the payment first and then call the payment company, with our number. If there is no answer, we do not know what happened. So we ask again with the same number, and show 'we are checking' for so long. The company takes the money only once for one number.
>
> News from the company is signed, can come twice, and moves the status only forward.
>
> In the same transaction, we write lines into a book. The lines of each payment add up to zero and are never changed. A refund is a new set of lines.
>
> Every night, we compare our book with the company's list.
>
> The price: some buyers have to wait for an answer. But nobody pays twice without us finding it."
