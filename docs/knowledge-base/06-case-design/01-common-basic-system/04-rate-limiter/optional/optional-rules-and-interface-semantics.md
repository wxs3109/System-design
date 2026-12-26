# Optional: rules and interface semantics

What exactly is limited? One number per customer is a beginning. Real products have several.

## Which requests share a bucket?

A **rule** says which requests it is for, and who shares a bucket:

| Rule | One bucket for each | Limit |
|---|---|---|
| All requests with a key | customer | 100 per second |
| `POST /reports`, slow and expensive | customer | 5 per minute |
| `POST /login` | IP address | 10 per minute |

At the login, nobody has shown a key yet. So the IP address is the best that you have, even if a whole office shares one.

A request can meet two rules. Then both must say yes.

An expensive request can also take more tokens. A year of weather data may cost 20, and one day costs 1.

## The answer got lost

The gateway asks the store, and the answer does not come back. Was the token taken? The gateway does not know. If it asks again, it may take a second one.

For normal requests, accept this. The customer loses one token of 100. Only if a request costs very many tokens, send a number with the question, so that the store can recognize the repeat.

## Try a new rule before it hurts

You want to limit `POST /reports` to 5 per minute. How many customers would that hit? Let the rule run for a week and only **write down** what it would refuse. This is often called shadow mode. If 300 good customers are on the list, 5 is too low.
