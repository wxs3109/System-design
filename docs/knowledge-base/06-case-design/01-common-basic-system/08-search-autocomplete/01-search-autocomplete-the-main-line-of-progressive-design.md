# Search Autocomplete: progressive design

## Prepare the answer for each beginning

We have a list of 10 million searches and how often each one was made:

| search | last 7 days |
|---|---|
| pizza dough | 310,000 |
| pizza sauce | 120,000 |
| pizzelle | 9,000 |

Mia types `p`. Now 400,000 searches begin with `p`. Reading all of them and taking the ten best would need seconds.

But the answer for `p` is **the same for everybody**, and it changes slowly. So prepare it. For each beginning, save the ten best:

| beginning | the ten best |
|---|---|
| `p` | pasta salad, pancakes, pizza dough, … |
| `pi` | pizza dough, pizza sauce, pie crust, … |
| `piz` | pizza dough, pizza sauce, pizza oven, … |

Now each letter is one look into a table. Save only beginnings up to 20 letters. Nobody needs help after that.

How large is it? 10 million searches have, with many shared beginnings, perhaps 60 million different beginnings. With ten suggestions of 25 bytes each, this is 60 million × 250 bytes = **15 GB**. This fits into the memory of one machine. So take some machines with the *same* table. Then each of them can answer everything, and one may break.

(A tree of letters needs less space. How it works is in [prefix index](../../../03-data-and-storage/10-specialized-indexes/01-prefix-index-and-stored-top-results.md).)

## A request with every letter

Mia types `pizza` in one second. That is five requests. Most of them are useless, because she types on before the answer is there.

- **Wait a little.** The browser asks only when she has not typed for 100 ms. If she types faster than that, five requests become one.
- **Remember.** If she deletes a letter, the browser may still have the answer for `pizz`. It can use it until the end time that the CDN has given it.
- **Ask the nearest place.** The answer for `pi` is the same for everybody. So a [CDN](../../../04-Infrastructure-Components/05-cdn-and-edge-delivery/README.md) can keep it for one minute. The short beginnings are asked for all the time, so most requests never reach us.

One small trap: the answers can come back in the wrong order. Mia has typed `pizza`. First comes the answer for `pizza`, and then the late one for `pi`. If the browser shows it, the suggestions jump back. So the browser compares: does this answer belong to what is in the field *now*? If not, throw it away.

If our service is down, there are no suggestions. But the search field must still work. So never let the page wait for it.

## What is new, and what must go

Each search is written down as an event. **Every night**, a program counts the last seven days and makes a new table. When it is ready and looks good, all machines change to it. If it looks strange, for example only half as large as yesterday, keep the old one.

**Something new.** At 14:00, a famous cook shows a "cloud cake" on television. Suddenly everybody searches for it. The table is from last night, so it knows nothing.

So a second, small program counts only the last hour. It makes a short list of searches that are *much more frequent than usual*. When Mia types `clo`, we take the ten best from both and put them together. The small list is made again every few minutes. So `cloud cake` is there soon.

Count each person only once per search. Otherwise one person with a program could push any words into the suggestions.

**Something that must go.** Somebody's name appears together with an insult. It must be gone within a minute. We cannot wait for the night.

So there is a **list of forbidden words**. Each machine loads it every 30 seconds, and looks into it directly before it answers. This is why we save a few more than ten suggestions for each beginning: when one is taken out, another one moves up. The CDN must not keep the old answer longer than 30 seconds in this case, so we choose 30 seconds and not a minute.

### Say it in two minutes

> "For each beginning I save the ten best searches in advance. So each letter is one look into a table of about 15 GB, which fits into memory. Several machines have the same table.
>
> The browser waits 100 ms before asking, and a CDN answers the short beginnings.
>
> A new table is made every night from the last seven days. A second small list has what is popular in the last hour. A list of forbidden words is checked directly before the answer.
>
> The price: a normal change in popularity is visible only the next day."
