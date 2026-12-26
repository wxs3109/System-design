# Sagas and Business Workflows

An agency sells complete parties on its website: a room, a band and the invitations. The room belongs to one company, the band to another, and the payment goes through a third. Each has its own database, so no transaction can cover all of them.

You know the answer already: a [saga](../../02-core-concepts/09-concurrency-control-and-distributed-transactions/03-local-affairs-2pc-and-saga.md) is a row of small steps, and if one fails, the earlier ones are taken back. This lesson is about the two questions that come next. In which order do you put the steps? And what do you do when it goes wrong in the middle?

## Put the steps in the right order

First ask for each step: what does it cost to take it back?

| Step | Taking it back |
|---|---|
| Hold the room for an hour | Free |
| Reserve €2,000 on the customer's card | Free. The money has not moved yet |
| Book the band | Costs €300 |
| Send the invitations | Impossible |

So the order is nearly clear: **what is easy to take back comes first, and what is impossible comes last.**

1. Hold the room.
2. Reserve the money on the card.
3. **Book the band.** From here on, going back is expensive.
4. Take the reserved money.
5. Make the room booking final.
6. Send the invitations.

Most things that can go wrong happen in steps 1 to 3: the room is taken, the card is refused, the band has no time. Until then, going back is free.

After step 3, the direction changes. The band is booked, the room is held and the money is reserved. There is hardly a reason left why step 4 or 5 should be refused. If they fail, it is mostly because a computer does not answer. So now you do not go back. You **try again until it works**, before the hour for the room is over. Send the same number with each try, so that the payment company does not take the money twice.

### Who remembers where the party is?

One program leads. It saves "party 31: steps 1 and 2 are done" after each step, and after a restart it goes on from there. This is **orchestration**. You can write it yourself with a table, or use a [workflow platform](../../04-Infrastructure-Components/08-workflow-and-long-running-task-platforms/README.md).

In the other way, **choreography**, nobody leads. The band program hears "money is reserved" and books the band, and so on. With two steps, this is nice and simple. With six, it is hard to find out where party 31 is now.

And the customer? After the click, the website says "we are preparing your party", and not "your party is booked". That is true only after step 5.

## Compensation and unknown outcomes

**The band says no.** Go back, the last step first: release the money, then release the room. The customer reads: "The band has no time on this day."

Taking back can fail, too. If the card company does not answer, try again later, until it works. And if it still does not work after a day, a person must look at it. Write each step into the database, so that this person can see what happened.

### No answer is not "no"

The program asks to book the band, and after 10 seconds there is no answer. Perhaps the band never got the request. Perhaps it is booked, and only the answer got lost.

If you now treat this as "no" and tell the customer that it did not work, a band may stand in front of a closed door. So ask first: "Do you have a booking for party 31?"

| Answer | What to do |
|---|---|
| Yes | Go on with step 4 |
| No | Try again, with the **same number** 31. If the first request arrives late, the band still sees that it is one party |
| Still no answer | Wait and ask again |

### The customer cancels in the middle

While the program is waiting for the band, the customer clicks "cancel". Now two things want to change the party at the same time. The row of party 31 decides:

```sql
UPDATE parties SET status = 'CANCELLING' WHERE id = 31 AND status = 'PREPARING';
```

The step "the band is booked, go on" has the same condition, and changes `PREPARING` to `PAYING`. So only one of the two still finds the status `PREPARING`, and the other changes nothing.

If the cancel wins and the band then says "booked", the band must be cancelled as well. It costs €300. Who pays this is not a question for the program. Ask the agency before you build it.
