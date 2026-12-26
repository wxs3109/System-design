# Optional: refunds and paying the shops

## Giving money back

Mia bought three things for 80 euros and sends one back, for 30. Later she sends another one, for 25. Is there still enough left to give back?

The payment has a field for this. We change it with the same trick as always, one update with a condition:

```sql
UPDATE payments SET refunded = refunded + 3000      -- 30 euros in cents
WHERE id = 900 AND refunded + 3000 <= amount;
```

If two people in our office click at the same time, they can never give back more than 80 together.

The refund itself is like a small payment, in the other direction. It has its own number, for example `r-17`, and its own status. If the company does not answer, ask again with `r-17`.

## Paying Tom

Every Monday, Tom gets his money. His lines add up to −1,204, so 1,204 euros belong to him. The order of the steps is important:

1. **Write it down first:** a payout `o-88` of 1,204 euros, and the lines: Tom +1,204, "money on its way" −1,204. Now Tom's total is zero. If the program runs a second time, there is nothing left to pay.
2. **Then send it** to the bank, with the number `o-88`.
3. When the bank says "done", move it from "on its way" to "paid".

If we did step 2 first and then died, the program would send Tom his money again.

## The money that comes back later

On Tuesday, a customer returns a lamp. Tom's 76 euros are already gone. So now he owes us 76. Next Monday, he gets less.

If a shop closes in this time, we lose the money. So for new shops, we wait some days longer before the first payout, and keep a small part for a while.
