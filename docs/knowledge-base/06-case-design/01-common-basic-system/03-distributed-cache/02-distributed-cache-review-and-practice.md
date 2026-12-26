# Distributed Cache: review and practice

Take 20 minutes, a piece of paper and [the task](README.md).

1. **5 minutes.** How many machines? Calculate it twice: for the memory and for the reads.
2. **4 minutes.** You add one machine. Which keys move? What would the database feel if you did not copy the data?
3. **6 minutes.** One machine breaks. How many reads per second go to the database now? What do you do about it?
4. **5 minutes.** One product gets 400,000 reads per second. Why do more machines not help?

Then say the design in two minutes, and compare with the [short answer](REVIEW.md).
