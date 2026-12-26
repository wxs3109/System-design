# Data inventory, sources of truth and access patterns

A podcast app keeps four things for each episode:

1. its title and description
2. the audio file
3. the list of plays: who listened, and when
4. the number under the episode: "12,408 plays"

An accident destroys one of them, and there is no backup. Which one could you get back? Only the fourth: count the list of plays again, and the number is there. The other way round does not work. The number does not tell you who listened.

So the first thing to know about any data is its **role**:

| Role | In the app | How it changes | If it is lost |
|---|---|---|---|
| **Entity:** a thing with a current state | Episode, user | It is updated | Gone. Needs a backup |
| **Event:** something that happened | "Ana played episode 5 at 20:14" | Never. New ones are added | Gone. Needs a backup |
| **Blob:** a large file | The audio file | It is replaced as a whole | Gone. Needs a backup |
| **Derived data:** calculated from the others | Number of plays, search index, a smaller audio file | It is calculated again | Calculate it again |

## Source of truth and ownership

The title "Bees in Winter" is stored in the episode table, in the search index and in a cache. The author corrects a typing error. For a minute, the three say different things. Which one is right?

Decide this before it happens. One place is the **source of truth**. Here it is the episode table. The others are copies.

Two rules follow:

- **Change only the source.** If somebody repairs the title directly in the search index, the next rebuild brings the error back.
- **If two copies disagree, ask the source.** Do not count votes. Two old copies are still old.

Also say *who* may change the source. If three services write to the episode table, all three must know every rule, such as "a deleted episode stays deleted". It is simpler if one service owns the table, and the others ask that service.

## Query types and access paths

"Show the episodes of a podcast" sounds complete, but it is not. A news podcast with eight episodes a day has 14,600 of them after five years. At 2 KB each, "the episodes" is a 29 MB answer. Nobody scrolls that far.

A useful **access pattern** has four parts:

| Part | For the podcast page |
|---|---|
| Find by | One podcast |
| Order | Newest first. If two have the same time, the higher ID first |
| How many | 20, then the next 20 |
| How fresh | A new episode may appear after a minute |

Now the answer is 40 KB, and you can see which [index](../04-index-and-query-path/README.md) it needs.

The kind of question decides where to look for the answer:

| Question | Kind | Usual path |
|---|---|---|
| Open episode 5 | One record by its ID | Primary key |
| The newest 20 of this podcast | A short piece of a sorted list | Ordered index |
| Whom do I follow? Who follows me? | The same relation from both sides | One index for each direction |
| Episodes about "bees" | Words in a text | [Search index](../03-storage-type-and-selection/README.md) |
| Minutes played per country last year | A sum over much history | [A separate store for reports](../07-online-data-and-analytical-data/README.md) |

## A complete inventory

Put both halves together, and add the size. The app has one million episodes and five million plays a day:

| Data | Role | Read by | Size |
|---|---|---|---|
| Episode | Entity | ID, or podcast and time | 1 million × 2 KB = 2 GB |
| Audio file | Blob | Address from the episode | 1 million × 40 MB = 40 TB |
| Play | Event | Long periods, for reports | 5 million × 100 bytes = 500 MB per *day* |
| Number of plays | Derived from the plays | Episode ID | 1 million × 50 bytes = 50 MB |

This small table already contains most of the design:

- The audio is 20,000 times larger than the episodes, and nobody searches in it. It needs [another place](../06-large-object-and-object-storage/README.md).
- The plays overtake the episodes after four days. Nobody waits for them on a screen, so they can go to a store for reports.
- The numbers are tiny and are read on every page. Keep them ready, and repair them from the plays.

For your own case, fill in these four columns for the five or six most important kinds of data. If you cannot name the role of one, ask what happens when it is lost.
