# Leaderboard: progressive design

## "What is my place?"

We have a table `player, points`, with an index on the points. "The ten best" is easy: the first ten rows of the index.

But Ben has 3,480 points and asks: "What is my place?" The database has to **count** all players before him. If there are 1.2 million of them, it goes through 1.2 million rows. That takes a good part of a second, and 20,000 people per second want to know it.

We need a list that is always sorted, and that knows how many are before each place. This exists ready-made: the **sorted set** in Redis.

```text
ZINCRBY season-12  40  ben      → 3480     give Ben 40 points more
ZREVRANGE season-12  0 9        → the ten best
ZREVRANK season-12  ben         → 1204330  (it begins with 0)
```

How can it know the place without counting? Think of a street with signs: "From here to the next sign, there are 1,000 houses." You jump from sign to sign and add up the numbers. Only the last piece is walked house by house. With several levels of signs, 20 million players need only about 25 jumps. ([More about this](../../../03-data-and-storage/10-specialized-indexes/02-ranking-index-and-rank-of-one-item.md).)

Each player needs about 100 bytes. 20 million players are **2 GB**. So the whole season fits into the memory of one machine. Showing the board needs two commands, the ten best and the own place. So these are 45,000 commands per second, also no problem. Do not cut anything.

If two players have the same points, who is first? Redis takes the names in the order of the alphabet, backwards. If this is not good enough for your game, decide on another rule before you begin.

## The board is only a copy

Redis has everything in memory. If the machine breaks, the last seconds may be lost, or everything. In a game with prizes, this is not acceptable.

So the board is not the truth. The truth is a table with **every single result**:

| round | player | points | time |
|---|---|---|---|
| r-8812 | ben | 40 | 17:02:30 |

A result goes this way:

1. The game server sends "round r-8812: Ben 40 points". Never the player's own phone. Otherwise people would send themselves points.
2. Save the row. `(round, player)` can exist only once. So if the game server sends it twice, the second one is refused.
3. Through a queue, the board is changed.

In step 3, a message can also come twice. Then Ben would get 80 points instead of 40. So do not say "40 more". Calculate his **total** from the table, 3,480, and say "Ben now *has* 3,480". This can be said ten times, and it stays right. (An older total could arrive late. So take the larger one, because points only go up.)

If Redis breaks, a copy takes over. If all is lost, make a new board: add up the table for each player, 20 million totals, and fill them in. This takes some minutes. During this time, we show the ten best from a saved copy, and "your place is being calculated".

At the end of the season, the winners are calculated **from the table**, not from the board.

## A billion players

One day, the game has a billion players in one season. That is 100 GB, and 250,000 results per second. Now one machine is not enough.

The obvious way: cut the players into 20 parts by name. Then the ten best are easy: take the ten best from each part, and sort these 200. But "What is Ben's place?" means to ask all 20 parts: "How many of you are before Ben?", to add up, and to add one. This works, but each question costs 20.

Better: cut **by points**.

| part | points | players |
|---|---|---|
| 1 | from 50,000 | 2 million |
| 2 | 10,000 up to 49,999 | 48 million |
| 3 | 3,000 up to 9,999 | 150 million |
| 4 | less than 3,000 | 800 million |

Ben has 3,480, so he is in part 3. His place there is 90,000,000. Before him are parts 1 and 2 with 50 million players. So he is number 140 million. One question to one part, and a small table with the sizes.

(If one part gets too full, cut it into two. When Ben reaches 10,000, he moves from part 3 to part 2.)

And honestly: does somebody at place 140,000,000 want to know it exactly? "**Better than 86% of all players**" is nicer, and it can be calculated once per hour. So first ask who needs an exact place. Usually only the best 100,000.

### Say it in two minutes

> "The hard question is 'What is my place?', because a normal index has to count. A sorted set knows it in about 25 steps. 20 million players need only 2 GB, so one machine and a copy are enough.
>
> But the board is not the truth. Every result is saved in a table, only once for each round and player. The board gets the total, not 'plus 40', so a repeated message does no harm. If the board is lost, I make it again from the table. The winners are calculated from the table, too.
>
> For a billion players, I would cut by points, or show 'better than 86%' instead of an exact place.
>
> The price: the board is about a second behind."
