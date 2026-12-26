# Design a Leaderboard

A game has 20 million players. After each round, a player gets points. Everybody can see the ten best, and their own place: "You are number 1,204,331." Build this.

## The numbers

| | |
|---|---|
| Players in one season (one month) | 20 million |
| New results | 5,000 per second |
| "Show me the board" | 20,000 per second |
| Speed | 99% within 100 ms |
| A new result is visible | after about a second |

## What it promises

- The ten best and the own place are right.
- No result is lost, and none is counted twice.
- At the end of the season, we can prove who won.

Take 20 minutes and [try it yourself](02-leaderboard-review-and-practice.md). Then read [the design](01-leaderboard-the-main-line-of-progressive-design.md).
