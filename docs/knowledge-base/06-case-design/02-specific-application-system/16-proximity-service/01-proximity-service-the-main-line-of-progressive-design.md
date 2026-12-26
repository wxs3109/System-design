# Proximity Service: progressive design

## A number for each square

Each place has two numbers: how far north, and how far east. Ana wants the nearest 20 cafés within 500 m.

With a normal index on "north", the database finds all places in a stripe that is 1 km high and goes *around the whole earth*. That can be a hundred thousand places. Then it has to look at each of them: "And how far east are you?" A second index on "east" gives another stripe. A normal index can use only one direction well.

So we turn two numbers into one. Lay a net of squares over the map and give each square a name. The usual one is called **geohash**. A square of about 1.2 km × 0.6 km has a name with 6 letters, for example `u33db2`.

| square | place |
|---|---|
| `u33db2` | Café Rosa |
| `u33db2` | Bakery Kern |
| `u33db8` | Café Mond |

Now "which places are in this square?" is a normal question to a normal index. It finds some dozen places, not a hundred thousand.

The names have a nice rule: a longer name is a smaller square inside. `u33db2` is a part of `u33db`. So one index works for large and for small squares.

## On the other side of the border

Ana stands in square `u33db2`, but only 20 m from its edge. Café Mond is 50 m away, in the next square. If we ask only for her square, we do not find the nearest café!

So always ask for **her square and the 8 squares around it**. That is nine questions, or one question with nine names.

```text
┌────┬────┬────┐
│  1 │  2 │  3 │
├────┼────┼────┤
│  4 │Ana │  5 │
├────┼────┼────┤
│  6 │  7 │  8 │
└────┴────┴────┘
```

The nine squares together are larger than the circle of 500 m. So one more step is needed: **calculate the real distance** for each place, throw out what is too far, and sort. For some hundred places, this takes less than a millisecond.

How large should the squares be? At least as large as the distance that Ana chose. Then the circle always lies inside the nine squares. So for 500 m we take 6 letters. For 2 km we take 5 letters, squares of about 5 km.

Why not 5 letters for 5 km? Because the squares get narrower toward the poles, where the lines on the globe come together. In Berlin, a square with 5 letters is only 3 km wide. So leave some room.

## The full city and the empty mountains

In the middle of a large city, nine squares have 3,000 places. In the mountains, they have none.

**Too many:** the app shows only 20. So begin with a smaller circle of 80 m, with squares of 7 letters. If there are 20 cafés in this circle, stop: all others are farther away. If not, take the larger circle.

**Too few:** Ana searches in the mountains and finds nothing within 500 m. Say so, and offer: "Search within 2 km?" Then take the larger squares, 5 letters.

(Another way is a **quadtree**: only squares that are full get cut into four. It fits better, but is more work.)

**How many machines?** We need only the number, the kind (café, shop, …), the square and the position of a place for searching: about 100 bytes. 200 million × 100 bytes = **20 GB**. This fits into the memory of one machine. So do not cut the data. Take some machines with the *same* data, for the 5,000 searches per second and in case one breaks. Names, pictures and opening times come from another store, only for the 20 places that Ana sees.

New places are written into the normal database. Every minute, the search machines take the changes from there.

### Say it in two minutes

> "Two directions do not fit into one normal index. So I lay squares over the map, and each square has a name. A search asks for the square of the user and the eight around it, because the nearest place can be on the other side of a border. Then I calculate the real distance, throw out what is too far, and sort.
>
> The squares are as large as the distance that the user chose. In a full city, I begin with a smaller circle. If nothing is found, the user can choose a larger one.
>
> The search data is only 20 GB. So every machine has all of it, and I can add copies.
>
> The price: a new café is visible about a minute later."
