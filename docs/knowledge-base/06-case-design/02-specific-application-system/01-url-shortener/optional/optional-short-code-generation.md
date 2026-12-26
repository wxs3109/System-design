# Optional: Short-code generation

Counting never gives the same code twice, and needs no second try. Two problems have to be solved: many servers need one counter, and people can guess the next code.

## One counter for many servers

If each new link asks one counter, all links wait for the same place. So a server takes a whole **block**:

1. Server A says: "I need numbers." It gets 1 to 100,000.
2. Server B gets 100,001 to 200,000.
3. Now both give out numbers by themselves, without asking.

With 1,200 links per second, somebody asks only about every 83 seconds. If the counter is down for a minute, most servers do not notice, because they still have numbers.

If server A dies after 300 numbers, the other 99,700 are lost. That is fine: there are 3,500 billion.

## Nobody should guess the next one

Written with 62 characters, 1,000,001 and 1,000,002 look nearly the same. So mix the number first: turn each number into **another number of the same size**, with a secret key, so that no two numbers become the same. 1,000,001 may become 2,718,281,828, and 1,000,002 something completely different.

It is like shuffling cards: every card is still there exactly once, but nobody knows which one comes next.

This stops people who count up. It does not make a link secret. Whoever has the link can open it.

## Dice or counting?

| | Dice | Counting |
|---|---|---|
| The same code twice? | Possible. The database refuses, try again | Never |
| Needs something extra? | No | A counter, blocks, and the mixing |
| Own names like `summer-tour`? | The same insert | Needs the check of the database anyway |

Dice are less work. Counting is better if a failed insert is expensive or the codes are nearly used up.
