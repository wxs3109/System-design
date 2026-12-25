# State Machine, Compensation and Reconciliation

## Why do we need a state machine?

A table of payments has a column `paid`: true or false. Then a charge times out. Which value do you write? "False" is a claim that may be wrong. The app offers "pay again", and Ana pays twice.

You need a third answer. So give the payment a **state**, and write down which steps are allowed:

```mermaid
flowchart LR
  CREATED --> PROCESSING --> SUCCEEDED
  PROCESSING --> FAILED
  PROCESSING --> UNKNOWN
  UNKNOWN --> SUCCEEDED
  UNKNOWN --> FAILED
```

This is a **state machine**. It answers questions that a true/false column cannot:

| State | What the user sees | What the system does |
|---|---|---|
| `PROCESSING` | "Please wait" | Waits for the answer |
| `UNKNOWN` | "We are checking your payment" | Asks the provider again and again |
| `SUCCEEDED` | "Paid" | Nothing more. This is final |
| `FAILED` | "Declined. Try another card" | A new attempt is a *new* payment |

An arrow that is missing is as important as one that is there. There is no arrow from `SUCCEEDED` to `FAILED`.

## Conditional state transition

Messages come late and in the wrong order. Ana's payment has succeeded, and then an old message says "failed". The update itself must refuse it:

```sql
UPDATE payments
SET state = 'SUCCEEDED', provider_txn_id = :txn
WHERE payment_id = :payment_id
  AND state IN ('PROCESSING', 'UNKNOWN');
```

If one row changes, write the entries in the books and the outbox row in the *same* transaction. If no row changes, it is usually the same success for the second time, and there is nothing to do.

The update for "failed" has the same condition. So whichever message comes last, it cannot overwrite a final state.

## Designing compensation for each Saga step

Write one line for each step *before* you build it. For the ticket shop:

| Step | Number that stays the same in retries | Way back |
|---|---|---|
| Hold the seat | `hold_id` | Free it. Or simply wait, because it expires |
| Charge | `payment_id` | Refund, with its own number |
| Issue the ticket | `ticket_id` | Mark it as invalid |

Usually you go back in the opposite order. If a refund fails again and again, a person must look at it. It is Ana's money.

## Reconciliation after missed events

Everything is built correctly: states, conditions, outbox, retries. Can the data still be wrong? Yes. Perhaps a message from the provider never came, or somebody corrected a row by hand. No error appears. So once a day, compare *two independent records*:

| | Our books | Provider's list |
|---|---|---|
| Payments of yesterday | 10,000 | 10,003 |
| Sum | 512,300 | 512,450 |

The totals differ, so something is wrong. To see what, match the two lists by payment number. Perhaps some customers have paid and got nothing. Now you find them before they call.

Compare the same period on both sides. A payment at 23:59:59 may be in yesterday's list on one side and in today's on the other. So look at the neighbouring day before you call it missing.

## Making reconciliation reliable

The comparison is a program, too, so it can be wrong:

- **First only report.** Let a person check some of the differences. Then allow simple repairs automatically.
- **A repair uses the normal way,** with the same condition and the same numbers. If the payment has been repaired in the meantime, nothing happens.
- **Keep the position.** With ten million rows, it must be able to continue after a crash.
- **Write down each decision.** Who changed what, when and why?

See [News Feed Observability and Recovery](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/12-observability-and-recovery.md) for a comparison without money.

## Payment confirmation and recovery

Here is the complete path of one payment:

```mermaid
flowchart TD
    A[Save the payment] --> B[Call the provider]
    B -->|Paid| C[Write it in the books]
    B -->|Declined| D[Save the failure]
    B -->|Timeout| E[UNKNOWN]
    E --> F[Ask, or wait for the provider's message]
    F -->|Paid| C
    F -->|Declined| D
    F -->|No answer for a long time| G[Compare lists, then a person]
```

Three ways lead to "Paid": the direct answer, the answer to our question, and the provider's message. Two of them can arrive in the same second. That is why all three must use the *same* conditional update. The first one changes the row and writes the books. The second one changes 0 rows and writes nothing.

If you build a separate piece of code for each way, one of them will forget the condition.

Decide in advance when to stop asking. For example: every few seconds at first, then every few minutes, and after 24 hours a person looks at it. "We do not know" is an honest state, but not a final one.

## Double-entry postings and verified callbacks

A payment's state says what happened to one payment. It does not say how much you owe each party today. A **ledger** answers that, and its entries can be checked.

### Record both sides of every event

An **account** is a named running total, such as "money the card processor owes us" or "money we owe River charity". Each event creates one ledger transaction with two or more **postings**. A posting adds an amount, positive or negative, to one account. The postings of a transaction must sum to zero in each currency.

In this example, a positive amount means something we hold, are owed or have spent. A negative amount means something we owe or have earned. Accountants call the two sides debit and credit.

Store amounts as whole numbers in the smallest unit: USD 40.00 is `4000`.

### Worked example: a donation, a fee and a refund

A donor gives USD 40.00 to River charity through our site. The card processor keeps a fee of USD 1.20, which our site has agreed to pay. Later the donor asks for the money back. The processor pays back the full amount, takes it from what it owes us and keeps its fee.

| Account | Donation | Refund | Balance |
|---|---|---|---|
| Processor owes us | +3,880 | −4,000 | −120 |
| Processing fees paid | +120 | 0 | +120 |
| Owed to River charity | −4,000 | +4,000 | 0 |
| **Sum** | **0** | **0** | **0** |

After the refund we owe the charity nothing, we owe the processor 120 cents, and the fee is our cost. A single status "donation refunded" would hide that cost.

### Never edit, add a reversal

Do not change or delete a posting. If USD 9.00 was posted to the wrong charity, add a transaction with the opposite signs, and then post the correct one. Later everybody can see the mistake and the correction.

Write all postings of a transaction in one database transaction, and refuse it if the sum is not zero. This check finds a wrong amount on one side. It does not find a wrong account. For that you need a [comparison](#reconciliation-after-missed-events).

### Verify a callback before trusting it

The provider's message (a **callback** or webhook) arrives at a public address, so anybody could send "donation succeeded". Check three things: the provider's **signature**, the **time** of the message, and your **own record**. Payment, amount and currency must fit.

Then, in *one* transaction, save the event number, use the same [conditional transition](#conditional-state-transition) as everywhere else, and write the books only if the state changed. Only after that answer "received". If you crash before, the provider sends the message again.

### When a full ledger is too much

If you never hold money for others, a payment state and the provider's reports may be enough. Likes and page views do not need balanced postings. Use a ledger when several parties have a claim on the same money and you must explain every balance.

## Payment recovery metrics

Which numbers show that this works? Count what is *stuck* and what does *not fit*:

| Number | Why |
|---|---|
| Age of the oldest payment in `UNKNOWN` | Somebody has been waiting for so long. An average would hide it |
| Refunds that are not confirmed after a day | Somebody else's money |
| Differences in the daily comparison, and how old they are | Something fails without an error |
| Refused state changes | A few are normal. A sudden rise is a bug, or an attack |
| Sum in our books minus sum at the provider | Must be explained down to the last cent |

## The cost of recoverable workflows

All this costs tables, jobs, and people who look at the rest. For a payment of 100, a lost event is expensive, so it is worth it. For the number of likes, it is not. Keep the likes themselves, and count them again at night.
