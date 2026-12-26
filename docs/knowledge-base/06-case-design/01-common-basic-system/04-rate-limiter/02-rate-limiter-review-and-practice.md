# Rate Limiter: review and practice

Take 20 minutes, a piece of paper and [the task](README.md). Do not look at the design.

1. **3 minutes.** What does a customer get, and what does a refused customer see?
2. **5 minutes.** Draw it for one gateway. How do you count? Go through one second with numbers.
3. **5 minutes.** Now there are 50 gateways. What goes wrong first?
4. **4 minutes.** How many questions per second does your store get? One server can answer 100,000. How many servers do you need?
5. **3 minutes.** The store dies. What does the customer see?

Then say the whole design aloud in two minutes, and compare with the [short answer](REVIEW.md).

You did well if you found these three by yourself: the bucket must be shared, the last token must be taken in one step, and somebody has to decide what happens when the store is down.
