# Spatial index: cells and neighbours

A city app shows drinking fountains within 1 km of the user, nearest first. Fountains rarely move. Calculating one distance is easy. The question is how to avoid doing it for every fountain.

## Why two ordinary indexes read too much

Take an area of 100 km × 100 km with 1,000,000 fountains spread evenly: 100 per km². The answer lies inside a 2 km × 2 km box around the user, which holds about 400 fountains.

An index on latitude finds every fountain in a strip 2 km high, but 100 km wide: 20,000 entries. An index on longitude finds a similar strip the other way. The database must read a whole strip to find 400 fountains.

A combined index on `(latitude, longitude)` does not help. After a *range* in the first column, the entries are not in order by the second one.

## Give each point a cell

Divide the map into squares and store the square's ID with each fountain. On a flat map measured in km, with squares of 1 km:

```text
cell = (floor(x / 1), floor(y / 1))
index: (cell, fountain_id)
```

A point such as (3.95, 2.50) lies in cell (3, 2). Two coordinates have become one key, so an ordinary index can read "all fountains in this cell".

For the whole Earth, a common form is a **geohash**: a text in which each further letter divides the cell into smaller ones. All points in cell `u4p` have an ID that begins with `u4p`.

### The boundary problem

The user stands at (3.95, 2.50), in cell (3, 2). There are three fountains:

| Fountain | Position | Cell | Distance |
|---|---|---|---|
| A | (4.05, 2.50) | (4, 2) | 100 m |
| B | (3.10, 2.50) | (3, 2) | 850 m |
| C | (4.90, 3.40) | (4, 3) | about 1,309 m |

Reading only the user's cell returns B and misses A, the nearest one. Two close points can always lie on different sides of a cell edge.

So read the user's cell **and its 8 neighbours**. If the cell side is at least the radius, no point of the circle can be further away than the next cell, so these 9 cells cover the whole circle.

### The exact filter

The cells cover more than the circle, so their contents are only candidates:

1. Find the cells that cover the circle.
2. Read all their fountains.
3. Compute the exact distance and drop those over 1 km. C is dropped.
4. Sort by distance, then by ID for ties. The result is A, B.

## Choosing the cell size

For a cell side `s` and a radius `r`, `ceil(r / s)` rings of neighbours around the user's cell are enough. With r = 1 km and 100 fountains per km², of which about 314 are in the circle:

| Cell side | Cells to read | Area read | Candidates |
|---|---|---|---|
| 5 km | 9 | 225 km² | 22,500 |
| 1 km | 9 | 9 km² | 900 |
| 0.5 km | 25 | 6.25 km² | 625 |
| 0.1 km | 441 | 4.41 km² | 441 |

Large cells read many useless candidates. Tiny cells need many separate reads. A side close to the radius is a good start.

## Crowded and empty areas

In a crowded centre, one cell may hold thousands of points. If the app needs only the nearest K, use small cells and expand ring by ring.

When may the search stop? Having K results is not enough. Look again at the user at (3.95, 2.50) with K = 1:

- **Own cell only:** B is found at 850 m. But the edge of the cell is only 50 m away, so only 50 m around the user is fully covered. Something closer may lie beyond. Continue.
- **After one ring:** the block covers x from 2 to 5 and y from 1 to 4. Its nearest edge is 1,050 m away. A is at 100 m, so nothing unseen can be closer. Stop.

The rule: stop when the K-th best distance is smaller than the distance that is fully covered. In an empty area, also stop when the radius of the search is covered, and return fewer than K results.

## Keeping the index correct

The cell is calculated from the position. So if a fountain moves, change both in one transaction. If the index lives in another system, delete the entry in the old cell and add one in the new cell.

## When a plain query is enough

With a few thousand points, calculating every distance is simple and always correct. And if your database has a spatial index, use it before you build your own cells. It does the same work for you.
