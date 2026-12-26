# Cache Read Path

On the day of a big game, 3,000 people per second open the same page of a football club: teams, stadium, kick-off at 20:00. The data is the same for everybody and hardly ever changes. This is a perfect job for a [cache](../../04-Infrastructure-Components/04-distributed-cache/README.md).

Then the police ask the club to start at 18:00. Now every old page in the cache is a problem. So let us follow the data and look for the places where an old value can stay.

## Hits, misses and writes

The club uses the most common way. It is called **cache-aside**, because the website itself looks after the cache.

**Reading:**

1. Ask the cache for `match:71`. If it is there, show it. This is a **hit**.
2. If not, it is a **miss**. Read it from the database.
3. Put it into the cache, for ten minutes, and show it.

**Writing:** the game moves from 20:00 to 18:00.

1. Change the **database**.
2. Then **delete** `match:71` from the cache. The next reader brings the new time.

Two questions come up in many interviews:

**Why the database first?** If you delete first, a reader can come in between. The reader finds nothing, reads the old 20:00 from the database, and puts it back into the cache.

**Why delete, and not write 18:00 into the cache?** Two employees may change the time shortly after each other. The two new values can reach the cache in the wrong order, and then the older one stays. After a delete, the next reader takes what is in the database.

What if the program stops between 1 and 2? Then the cache says 20:00 until the ten minutes are over. So always give an entry an end time, even if you also delete.

(Some caches can load a missing value themselves. This is called **read-through**. The website gets simpler, but the questions stay the same.)

## Concurrent misses and late fills

After the delete, there are two different traps.

### Everybody misses at the same time

The entry is gone, and 3,000 people per second want it. The database needs 50 ms for an answer. In these 50 ms, 150 more requests arrive, find nothing, and ask the database for the same row.

So let only **one** of them ask, and let the others wait for its answer. If each of the club's 20 servers does this for itself, the database gets at most about 20 requests and not 150.

### An old value comes back

| Time | What happens |
|---|---|
| 14:00:00 | Reader A finds nothing in the cache and reads **20:00** from the database. Then A is slow |
| 14:00:01 | The club changes the database to **18:00** and deletes the entry in the cache |
| 14:00:02 | A wakes up and puts **20:00** into the cache |

Everybody did the right thing, and for ten minutes the page is wrong. The delete came too early to catch A.

This is rare. For most pages, it is enough that the entry ends after a short time. If it is not enough, use **versions**. Each change in the database gets a number: 20:00 is version 5, and 18:00 is version 6. With the delete, the cache keeps a small note: "not older than 6". Now A comes with version 5 and is refused. The cache must do the check and the write in one step, or somebody can slip in between.

Letting only one reader ask does not help here. That protects the database, not the truth.

## Freshness, deletion and permission revocation

How old may a value be? Ask this for each kind of data, not once for the whole site:

| Data | May be old for | So |
|---|---|---|
| Photo of the team | A day | Cache it for a day |
| Kick-off time | One minute | Delete it after a change, and let it end after less than a minute |
| Who may open the members' page | **Not at all** | Check it at every request |

### One minute is not one minute

The end time counts from the moment when the value goes **into the cache**, not from the change in the database. So add up everything that can keep an old value alive:

```text
the replica that you read is behind      5 seconds
the reader is slow                       5 seconds
the cache keeps the value               60 seconds
                                        ----------
                                        70 seconds
```

If you promised one minute, the cache may keep it for at most 50 seconds.

What if the program stops before it deletes the entry? If waiting for the end time is too long, save the task "delete `match:71`" together with the change in the database. After a restart, it is still there. This is the [outbox](../03-reliable-event-publishing-path/README.md).

### Rights are different

Paul leaves the club. From now on, he must not see the members' page. An end time of 5 seconds still gives him 5 seconds. A message "delete Paul's rights" can come late.

So the *page* may be in the cache, but not the decision. Before each answer, the server asks the place where the rights are kept. If this place does not answer, Paul does not see the page.
