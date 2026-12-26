# Orders of an online shop

Leo buys a pair of shoes. Three things must happen: the shoes are taken from the stock, the money is taken from his card, and the warehouse gets the order. This is one page that shows how other cases fit together. You do not need to practice this case.

## Three services, and no common transaction

Stock, payment and warehouse are three services with three databases. The payment company even belongs to somebody else. So there is no transaction around all of them. What if the money fails after the shoes have been taken?

Do one step after the other. For each step, know how to **undo** it. This is called a [saga](../../../05-general-design-patterns/06-saga-and-business-workflow/README.md).

| Step | If a later step fails |
|---|---|
| 1. Reserve the shoes for 15 minutes | give them back |
| 2. Take the money | send the money back |
| 3. Mark the shoes as sold, and tell the warehouse | – (try again until it works) |

The order itself knows where it is:

```text
created → reserved → paid → sent
    └────────┴──→ cancelled
```

If the program breaks, another one looks for orders that have been in the same state for too long, and goes on from there. Each step carries the number of the order, and each service skips what it has already done for this number. So trying twice does no harm.

Why this sequence? The step that is hardest to undo comes as late as possible. Shoes can be given back in a second. Sending money back takes days. And a packet on its way is gone.

## The parts that you know already

| Question | Case |
|---|---|
| The last pair of shoes, and two people | [Ticket booking](../08-ticket-booking/README.md) |
| Taking the money, exactly once | [Payment](../09-payment-processing/README.md) |
| Finding "red shoes" | [Product search](../11-search-and-autocomplete/README.md) |
| "Your order is on its way" | [Notification](../../01-common-basic-system/07-notification-system/README.md) |

**What to remember:** many small steps, each with a way back, and an order that knows where it is.
