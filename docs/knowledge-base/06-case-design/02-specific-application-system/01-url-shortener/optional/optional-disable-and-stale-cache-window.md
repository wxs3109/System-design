# Optional: Disable and the stale-cache window

We said: change the database, then delete the entry in the cache. There is a small hole in this plan.

## The slow reader

| Time | What happens |
|---|---|
| 10:00:00 | A server does not find `k7Qm2xB` in the cache. It reads the row: "works". Then the server is slow |
| 10:00:01 | We change the row to "stopped" and delete the entry in the cache |
| 10:00:02 | The slow server puts "works" into the cache |

Now the bad link works again, until the entry in the cache ends. If the entry is kept for five minutes, we broke our promise.

## Three ways to close the hole

- **Let entries end soon.** 25 seconds in the cache and 30 in the CDN are 55 seconds. Count the 25 seconds from the moment when the *database was read*. Then a slow server does not matter. The price: the database gets more questions.
- **Delete twice.** Delete again after a few seconds. Simple, and it helps nearly always. "Nearly" is the weak point.
- **A list of stopped links.** Bad links are few, perhaps some thousand. Each server keeps the whole list in memory, gets news every few seconds, and looks at the list **before it answers**. Then it does not matter what the cache says.

Take the first one if the database can carry it. Take the list if the cache has to keep entries for a long time.

The list works only on our servers. The CDN does not know it, so its 30 seconds stay.
