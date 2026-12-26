# Ticket Booking: Case Review

The short answer to the [practice](02-ticket-booking-review-and-practice.md).

| Question | Answer |
|---|---|
| How many orders? | 50,000 seats ÷ 2.5 = 20,000. Very little |
| Two people, one seat? | One update: only from `FREE` to `HELD`. 1 row or 0 rows |
| Four seats? | One transaction: all or none |
| At most six? | A count for each account, changed in the same transaction |
| Not paid? | A program sets the order to `EXPIRED` and frees the seats. If it stops, seats are blocked longer, never sold twice |
| Paid too late? | Only `HELD` can become `PAID`. Too late: money back. The same news twice: nothing |
| Ten million people? | A waiting room with random places. Let in as many as the shop can handle: 2,000 per minute × 5 minutes = 10,000 |
| The seat map? | From a cache, one second old. The database decides |

If you missed one, read its page in [the design](01-ticket-booking-progressive-design-mainline.md) again. Three days later, draw everything from memory.
