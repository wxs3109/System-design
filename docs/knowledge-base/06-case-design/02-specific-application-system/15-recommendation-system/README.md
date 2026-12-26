# Recommendations

Mia opens a video app. It shows 20 films that she will probably like. There are 10 million films. This is one page about the way from 10 million to 20. You do not need to practice this case, unless you apply for a job in machine learning.

## Three steps, like choosing a book

You do not read every book in a library to choose one. You go to a shelf, take some into your hand, and then decide. The system does the same:

```text
10,000,000 films
   → 1,000    FIND: quick and rough
   →   100    SCORE: slower and better
   →    20    ARRANGE: so that it is a good page
```

**1. Find.** Several simple questions, each of them quick: What was watched by people who also watched Mia's last films? What is new from the people whom she follows? What is popular in her country? Each one gives some hundred films. Together they are about 1,000.

A usual way is this: each film and each person gets a list of numbers, a *vector*. Things that fit together have similar numbers. Then "find films for Mia" means "find the nearest vectors". For this there are [special indexes](../../../03-data-and-storage/10-specialized-indexes/README.md).

**2. Score.** A larger model looks at each of the 1,000 films: How probable is it that Mia watches it to the end? It uses much more information, such as the time of day and what she watched an hour ago. This would be impossible for 10 million, but for 1,000 it takes 50 ms.

**3. Arrange.** The best 20 could all be cooking videos from the same person. So mix them, take out what she has already seen, and add one or two new things. Otherwise the system never learns whether she likes something else, too.

## Two traps

- **The same number, calculated in two ways.** While the model learns, "films in the last week" is calculated from old data by one program. When it is used, another program calculates it. Even a small difference can make the results worse, and it is hard to find. So use the same program for both.
- **Is the new model better?** Nobody can say this by thinking about it. Give it to 5% of the people for two weeks, and compare.

If the scoring is too slow or down, show the popular films. An empty page is worse.

**What to remember:** first quick and rough, then slower and better.
