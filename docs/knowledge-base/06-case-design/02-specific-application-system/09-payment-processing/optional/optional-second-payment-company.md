# Optional: a second payment company

When exactly do we go over to company B? And what about the cards that people have saved with us?

## Deciding

Not after one error. A card without money is also an "error", and this is not the fault of A. So count only answers such as "server error" and "no answer". For example: in the last minute, there were at least 100 payments, and more than 30% of them ended like this. Then new payments go to B.

After some minutes, send every hundredth payment to A again. If they work, slowly send more.

## Saved cards

Mia has saved her card. We have only `tok_58`, and it works only at A. There are two ways:

| | How | Price |
|---|---|---|
| Two tokens | When Mia types her card, both companies get it, and we save both tokens | More work at the start. Old cards have only one token |
| A third company | It keeps the card numbers and gives them to A or B | One more company that can break, and it costs money |

If we have neither, Mia has to type her card again while A is down. For many sites, this is good enough.

## Is it worth it?

One million payments of about 80 euros per day are more than 3 million euros per hour. Company A is down for two hours per year, so this is about 6 million. Let us say that half of it comes back later. Then the shops sell 3 million less, and we lose our 5% of it: **150,000 euros per year**.

A second company costs a contract, the programming, a second nightly comparison, and people who understand it. If this is less than 150,000 per year, do it. In an interview, say this sum before you draw the second box.
