# Key-Value Store: review and practice

Take 30 minutes, a piece of paper and [the task](README.md). Do not look at the design.

1. **5 minutes.** How many machines do you need for 100 TB? Say how much one machine can do, and how many copies you want.
2. **5 minutes.** You have a key. How do you find its machines? Then add one machine. How much data moves?
3. **6 minutes.** A write arrives, and one of the three copies does not answer. What do you say to the client? What does a read do?
4. **6 minutes.** The network between two zones is broken. A customer changes the same cart on both sides. What do you have afterwards?
5. **5 minutes.** A machine is away for five minutes. Then another one is broken for ever. What happens in each case?
6. **3 minutes.** One key is read 100,000 times per second. What now?

Then say the whole design aloud in two minutes, and compare with the [short answer](REVIEW.md).

You did well if you found these three by yourself: a fixed step between key and machine, two of three for reading and writing, and an answer to "two versions of one cart".
