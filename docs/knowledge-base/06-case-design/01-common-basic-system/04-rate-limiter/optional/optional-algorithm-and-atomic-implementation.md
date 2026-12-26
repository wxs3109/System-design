# Optional: algorithm and atomic implementation

Nobody runs around and adds tokens every second. For each customer, the store keeps only two numbers: how many tokens there are, and when it last looked. The rest is calculated when a request comes.

## The script

```text
now       = clock of the store
tokens    = min(200, tokens + (now − last) × 100)     the new tokens, but not more than 200
last      = now
if tokens ≥ 1:   tokens = tokens − 1,  answer YES
else:            answer NO, try again in (1 − tokens) ÷ 100 seconds
```

An example: at 08:00:00.00, 0 tokens were left. The next request comes at 08:00:00.25. In between, 0.25 × 100 = 25 tokens were added. One is taken, 24 stay.

Three details:

- Use the clock of the **store**. The clocks of 50 gateways are never exactly the same.
- Keep parts of a token. If you round 0.4 down to 0 each time, a customer who asks very often never gets anything.
- After two quiet seconds, the bucket is full again (200 ÷ 100). A full bucket is the same as no bucket. So the store may forget it after that, which saves memory.

## Other ways to count

| Way | How | Weak point |
|---|---|---|
| Fixed window | Count per minute, begin again at zero | Twice as many at the change of the minute |
| Sliding log | Keep the time of each request | Exact, but needs a lot of memory |
| Token bucket | Two numbers per customer | Needs the script above |

For "1,000 per day", the fixed window is often enough. It is simple, and usually 2,000 around midnight hurt nobody.
