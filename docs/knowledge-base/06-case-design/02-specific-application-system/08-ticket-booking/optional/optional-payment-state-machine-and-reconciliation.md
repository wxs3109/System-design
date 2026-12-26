# Optional: Payment State Machine and Reconciliation

Leo paid too late and gets his money back. For him, this is not nice: the money leaves his account today and comes back in some days. Many payment companies offer something better, in two steps:

1. **Reserve** 80 euros on his card. He cannot spend them, but they are still his.
2. **Take** them later, or let them go.

So we do it in this order:

| Step | If it fails |
|---|---|
| 1. Reserve the money | No ticket. He tries another card |
| 2. Order from `HELD` to `PAID`, seats `SOLD` | Let the reserved money go. It never left his account |
| 3. Take the money | Try again, with the same number. The seat is already his |

The decision about the seat is now *between* the two steps. If Leo is too late, step 2 changes 0 rows, and we let the money go. No refund is needed.

The third step can fail, too, for example because the network breaks. Then the ticket is sold, and we do not know if the money was taken. So a program tries again with the same number until it knows. Do not wait too long: after some days, the bank gives the reserved money back to Leo.

## Comparing in the evening

Whatever we do, one day our table and the payment company will not agree. So every evening, we take their list of payments and compare it with our orders:

| We say | They say | What to do |
|---|---|---|
| `PAID` | paid | Nothing |
| `EXPIRED` | paid | Pay back |
| `PAID` | nothing | Try to take the money. If it is not possible, a person looks at it |

On most days, the list of differences is empty. If it is suddenly long, somebody must find out why.
