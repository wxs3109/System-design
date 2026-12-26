# URL Shortener: review and practice

Take 30 minutes, a piece of paper and [the task](README.md). Do not look at the design.

1. **3 minutes.** Which requests are there? What does each one answer?
2. **5 minutes.** How many new links and clicks per second? How much space in five years? How many characters does a code need?
3. **7 minutes.** How do you make a code? What happens if two people get the same one?
4. **7 minutes.** Draw the way of one click. What answers most of them?
5. **5 minutes.** A link must stop working within one minute. Which places still know it?
6. **3 minutes.** How do you count clicks for a very popular link?

Then say the whole design aloud in two minutes, and compare with the [short answer](REVIEW.md).

You did well if you found these three by yourself: the database decides whether a code is free, a copy near the people answers most clicks, and `301` or `302` is a real choice.
