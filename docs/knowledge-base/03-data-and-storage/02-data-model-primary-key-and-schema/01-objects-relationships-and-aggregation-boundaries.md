# Objects, relationships and aggregate boundaries

A flower shop delivers. Mia orders 10 tulips for €15 and a vase for €20, together €35. The flowers go to her mother. This is order 501.

Which records does the shop need? There are many nouns here: customer, order, tulips, vase, address, price. Not each of them is a record of its own.

## What gets its own ID?

Ask one question: **will anybody talk about this thing alone, later?**

| Thing | Alone? | So it is |
|---|---|---|
| Order 501 | Yes. "Where is order 501?" | A record with its own ID |
| Mia | Yes. She has other orders, too | A record with its own ID |
| "10 tulips, €15" | No, only as a part of order 501 | A line inside the order |
| €35 | No. One €35 is as good as another | A plain value |

A name is not an ID. There can be two Mias, and one of them may change her name.

The answer depends on the business. Suppose that the shop starts to deliver the tulips today and the vase tomorrow. Now people ask "Where is the vase?", and each line has its own state. So the line gets its own ID.

## Relationships with their own state

Mia follows the list "spring flowers". You could store the IDs of all her lists in her customer record. But then she turns off the emails for *one* list. Where do you save that? Not on Mia, and not on the list. It belongs to the connection between them:

```text
Subscription(customer_id, list_id, since, emails_on)
```

As soon as a relationship has data of its own, such as a date or a state, make it a record.

## Aggregate boundaries and atomicity

Mia adds a second vase for €20. Two things change: there is a new line, and the total goes from €35 to €55. If the program stops in between, the order has three lines worth €55 and says "€35". The shop loses €20.

The order and its lines are bound by a rule: *the total is the sum of the lines*. Records that must fit together after every change form an **aggregate**. Save changes to them in one transaction.

Mia is not part of it. If she gets a new phone number, no rule of order 501 is touched. The order only points to her with `customer_id`.

Keep an aggregate as small as its rule allows. Suppose that a hotel and *all* its orders were one aggregate, locked for each change. Then two employees who order at the same time would have to wait for each other, although no rule connects their two orders.
