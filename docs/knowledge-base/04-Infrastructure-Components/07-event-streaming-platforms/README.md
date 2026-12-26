# Event Streaming Platforms

A city has 5,000 rental bikes. Each ride makes two small messages: "bike 17 was taken at the station" and "bike 17 was returned at the harbour". Three programs want them: the map, the billing and the statistics.

With [pub/sub](../06-task-queues-and-pub-sub/README.md), each of the three gets a copy, and after "done" the copy is gone. That works well, until one day the team finds a mistake in the billing. For a week, it has charged night rides wrongly. Now it needs the messages of last week once more. But they are gone.

## A diary instead of a letter box

An **event stream** does not throw messages away. It works like a diary. New lines are written at the end, and nobody changes old ones. Each reader only remembers how far it has read:

```text
line:      1001      1002      1003      1004      1005
           17 out    42 out    17 back   8 out     42 back
                       ↑                              ↑
                    billing                          map
```

The billing has read up to 1002, and the map up to 1005. The number of the line is called the **offset**.

Now the team can repair the mistake. It corrects the program, sets the offset back to last Monday, and reads the week again. It compares the right prices with the bills and pays back the difference. The map does not notice anything.

A new program can also start at the beginning and read what happened before it existed.

| | Task queue | Event stream |
|---|---|---|
| What is in it | Work to do | What has happened |
| After "done" | The message is deleted | It stays, for example for 7 days |
| Who knows what is done | The queue, for each message | The reader, with one number |
| Read again | Normally not | Yes, set the number back |

The diary has an end, too. After the time you choose, here 7 days, old lines are deleted. If the billing is broken for 8 days, it loses a day. So choose a time that is longer than your longest repair.

**Kafka** is the best-known product. Do not take it because it is famous. If you only want to send emails later, a queue is much simpler.

## Partitioning, ordering and parallelism

One diary is written on one machine. If all cities of the country write into the same one, this machine may no longer be fast enough. So the diary is split into several, called **partitions**. Each has its own lines and its own offsets.

Which message goes into which one? You choose a **key**, and the same key always goes into the same partition. Here is a choice with four partitions:

| Key | What happens |
|---|---|
| None, spread evenly | "17 back" can be read before "17 out", and the billing is confused |
| The city district | Half of all rides are in the centre, so one partition has half of the work |
| **The bike** | All messages of bike 17 are in one partition, in the order in which they were written. The 5,000 bikes spread well |

So the rule is: **order exists only inside a partition.** Between bike 17 and bike 42 there is no order, and nobody needs one. Ask what must stay in order, and take that as the key.

The number of partitions also limits the speed. In one program, each partition is read by only one worker at a time. With four partitions, at most four workers are busy, and a fifth has nothing to do. So start with more than you need today, for example 12. Changing it later is unpleasant, because then bike 17 may move to another partition.

## Consumer groups and rebalancing

The billing runs on three machines. Together they are one **consumer group**: they share the work. The map is a second group and gets everything as well, at its own speed.

| Group | Machine | Reads partitions |
|---|---|---|
| Billing | A | 1, 2 |
| Billing | B | 3 |
| Billing | C | 4 |
| Map | D | 1, 2, 3, 4 |

Machine B breaks. After some seconds, the platform notices and gives partition 3 to A or C. This is called a **rebalance**. The reading stops for a short time and then goes on.

But where does it go on? After the last line that B has *saved* as done. In partition 3, B had finished line 520, but its last note said "done up to 500". So C begins at 501, and **lines 501 to 520 are done twice**.

You can choose only when to save the number:

- **Work first, then save the number.** After a crash, some lines are done twice.
- **Save the number first, then work.** After a crash, some lines are never done.

Nearly always take the first. Then make sure that "done twice" does no harm, for example with the number of the ride: a ride that has been charged is not charged again.

### One bad line stops the others

In a queue, a broken message can be put aside, and the others go on. In a partition, the worker reads line after line. If line 700 makes the program crash, it can never reach 701. So after some tries, write line 700 into a separate place, set an alarm, and go on.

### Is it fast enough?

Look at how far each group is behind the end. This is the **lag**. A lag of 100,000 lines may be one second or one hour, so turn it into time: how old is the line that we are reading now? And look at each partition. If one is an hour behind and the others are fine, the average looks good, but the riders on those bikes wait for their bills.
