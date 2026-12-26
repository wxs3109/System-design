# Rate Limiter: design review

The short answer to the [practice](02-rate-limiter-review-and-practice.md).

| Question | Answer |
|---|---|
| How do you count? | A token bucket for each customer: 100 new tokens per second, at most 200 |
| What does "too many" look like? | `429`, and when to try again |
| 50 gateways? | One shared bucket in Redis. Separate buckets would allow 50 times as much |
| Two ask for the last token? | Check and take in one step, in a script |
| 2,000,000 checks per second? | About 30 servers, split by customer |
| One very loud customer? | The gateway remembers a "no" until the next token |
| Redis is down? | Reading goes through, with an alarm. Expensive requests are refused |

If you missed one, read its page in [the design](01-rate-limiter-the-main-line-of-progressive-design.md) again. Three days later, draw everything from memory.
