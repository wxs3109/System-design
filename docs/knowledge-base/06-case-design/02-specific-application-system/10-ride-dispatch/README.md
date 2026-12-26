# Ride dispatch

Ana orders a car. The app looks for a driver near her, asks him, and he comes. This is one page about the hard part. You do not need to practice this case.

**The task:** 500,000 drivers are on the road. Each telephone sends its position every 4 seconds.

## Positions that change all the time

```text
500,000 ÷ 4 = 125,000 new positions per second
```

The search for near drivers works as in the [proximity service](../16-proximity-service/README.md): squares on the map, and the nine around Ana. But cafés do not move, and drivers do.

So positions are kept **only in memory**. Nobody needs to know where a car was 4 seconds ago. If the machine breaks, all positions are back after 4 seconds, because the telephones send them again. A driver who has not sent anything for 30 seconds is taken out.

(For the bill, the positions during a ride are saved elsewhere, through a queue.)

## Two people, one driver

Ana and Ben stand at the same station. For both, the nearest driver is Karim. He must not get both.

This is the same as with [the last seat](../08-ticket-booking/README.md), and it needs the database, not the memory:

```sql
UPDATE drivers SET state = 'asked', ride = 77, until = now() + 15 seconds
WHERE id = 'karim' AND state = 'free'
```

Only one of the two gets "1 row changed". The other one takes the next driver.

Karim has 15 seconds to say yes. If he says nothing, he is free again, and ride 77 goes to the next driver. If his "yes" comes after 20 seconds, it is too late: the state is not "asked for ride 77" any more, so it is refused.

**Who gets whom?** Always taking the nearest driver at once is not the best. Collect the orders of two seconds, and then divide the drivers so that *all together* wait the shortest time.

**What to remember:** positions are in memory and may get lost. Who has which driver is in the database and must be right.
