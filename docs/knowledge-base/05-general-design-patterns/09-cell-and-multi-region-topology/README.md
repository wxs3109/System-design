# Cells and Multi-Region Topologies

A company offers software for schools: timetables, marks, messages to parents. 2,000 schools use it, and all of them share the same servers and the same database.

On Monday morning, one school imports ten years of old data. The database is busy with it, and 2,000 schools cannot work.

## Choosing an isolation boundary

The import is not the real problem. There will always be some mistake. The problem is that **one mistake reaches everybody**.

So divide the schools into ten groups with 200 schools each. Each group gets its own servers, its own database and its own queue. Such a complete small copy is called a **cell**.

```mermaid
flowchart TD
  U[Schools] --> R[Router]
  R --> A[Cell 1: servers and database]
  R --> B[Cell 2: servers and database]
  R --> C[Cell 3 to 10]
```

If a school in cell 4 starts its import now, it can disturb 200 schools. The other 1,800 do not notice anything. New versions of the program also go to one cell first. If there is a mistake in it, you find it there.

**It works only if the cells share as little as possible.** If all ten cells ask the same login server at every click, and this server breaks, then all ten cells stand still.

It has a price: ten databases to update, some free space in each cell, and a report about all schools now needs ten sources. For 20 schools, one good installation is enough. (A cell is not a place on the map. All ten can stand in the same city.)

## Routing and ownership

A request comes from school 812. In which cell is it? A small **directory** knows: "school 812 → cell 4".

Every request needs this answer, so the directory would be a new part that can stop everybody. That is why the router keeps a copy in its memory. If the directory is down for an hour, the schools go on working. You only cannot move a school during this hour.

### Moving a tenant between cells

School 812 has grown a lot and should move to the new cell 11:

1. **Copy** its data to cell 11, while the school goes on working in cell 4. Then copy the changes that came in the meantime, again and again, until cell 11 is only seconds behind.
2. **Stop** the writing for school 812 in cell 4, and copy the last changes. This takes a few seconds.
3. **Change the directory:** "school 812 → cell 11".
4. **Cell 4 says no** from now on: "School 812 does not live here any more."

Why step 4? Some routers still have the old copy of the directory. They send a teacher to cell 4, who enters marks there. If cell 4 accepted them, these marks would sit in a database that nobody looks at any more. Cell 4 refuses, so the router asks the directory again and finds the right cell.

## Regional write models and network partitions

Now schools in Canada use the software, too. Each click travels to Europe and back, and this takes 100 ms or more. So the company opens a second **region** in Canada. Which one may change the data?

| Way | Good | Not so good |
|---|---|---|
| Europe writes everything, and Canada has a copy for reading | Simple | Each change from Canada is still slow |
| **Each school has a home region**, and only this one writes | Fast for each school, and one place decides | If a region fails, its schools must wait or be moved |
| Both regions write everything | Goes on even if one fails | The same mark can be changed in both places. Which one is right? |

For schools, the second way fits well. A school in Toronto is nearly always used from Toronto. The third way is difficult, so take it only if you have an answer to the question in the last field.

### The line between the regions breaks

Both regions are fine, but they cannot talk to each other. What happens to a school in Toronto?

- **Its teachers** notice nothing. All its data is in Canada.
- **An inspector in Europe** who wants to look at this school sees the copy in Europe, with the note "as of 10:42". Reading is fine if the note is there.
- **The inspector wants to change something.** This is refused until the line is back. Otherwise, two places would write.

What if the whole region in Canada fails? Then Europe can take over its schools. But first make sure that the old region can no longer write. This is the [failover](../../02-core-concepts/07-fault-tolerance-graceful-degradation-and-disaster-recovery/03-replication-failover-and-disaster-recovery.md) that you know. And check beforehand that Europe has enough free servers for all these schools.
