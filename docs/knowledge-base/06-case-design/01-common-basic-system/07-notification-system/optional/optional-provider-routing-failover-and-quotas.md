# Optional: provider routing, failover and quotas

The SMS company allows 500 messages per second. We have 20 senders. How do they stay below 500 together?

## Sharing one limit

If each sender counts alone and may send 25 per second, 20 × 25 = 500. This is simple. But when only five of them have work, we send 125 and waste the rest.

So count together: one [token bucket](../../04-rate-limiter/README.md) for each company, in a shared place. It gets one token every 2 milliseconds, and it holds only one. So nobody can save them up and send 1,000 at once. Each sender takes a token before it calls.

Now the kinds of messages. Advertisements may use at most 400 of the 500. If there are few codes, some of the 100 stay unused. This is the price for codes that never wait.

## Changing to the second company

When do we change? Not after one error. For example: more than half of the calls in the last minute failed, and there were at least 50 calls.

Then three things need care:

- **Messages without an answer.** Company A perhaps sent the code. If we give the same code to company B, Mia may get it twice. For a code, this is fine.
- **Not everything at once.** Perhaps company B allows us only 200 per second. So only codes go there. Advertisements wait.
- **Going back.** Send a few messages to A first. If they arrive, slowly send more.

And let company B carry 5% of the codes every day, also when all is well. A second company that nobody has used for a year usually does not work when you need it.
