# When a service is slow

At 12:00, the search service becomes slow. It needs 30 seconds for each answer. The other 59 services are fine. Ten minutes later, the whole company is offline. How can that happen?

## One slow service blocks the door

One copy of the gateway can have 5,000 requests open at the same time. Normally, a request takes 50 ms. Now look at the searches: 200 per second come to this copy, and each one stays for 30 seconds.

```text
200 × 30 = 6,000 places needed, only for search
```

That is more than 5,000. All places are taken by searches that wait. There is no place left for orders or payments, although these services are fast.

If the service said "no" at once, each place would be free again at once. **A slow answer is worse than a quick "no".**

Two things help together:

- **A time limit.** A good search takes 200 ms. So wait 1 second and then give up. Now only 200 × 1 = 200 places are taken.
- **An own limit for each service.** Search may never have more than 500 open requests in one copy. Number 501 gets an error at once. So at least 4,500 places stay free for the others.

## Retry amplification

A request to the database fails. So let us try again! The order service tries three times. The gateway gets an error, and also tries three times. The app does the same.

```text
3 × 3 × 3 = 27 calls to a database that already has a problem
```

So the retries kill it completely. Two rules:

1. **Only one level tries again**, the one directly before the problem. The others pass the error on.
2. **Not too often.** At most 10% of all calls may be retries. If everything fails, trying again does not help anyway.

And never repeat a payment blindly. Only repeat what does no harm the second time.

## Overload protection sequence

It is Black Friday. 60,000 requests per second come, but we can do 30,000. If we take all of them, all become slow, and nobody gets anything. So say no to some of them, as early as possible, and in this order:

1. Too many requests from one user: refuse them.
2. Nice, but not necessary, such as "you may also like": leave it out.
3. Search and reading: refuse some of them.
4. Paying goes on until the very end.

To say "no" costs 0.1 ms. To do half of the work and then give up costs much more.

## Choices when dependencies fail

What does the gateway do if one of its own helpers is down?

| Helper | Then |
|---|---|
| The store that counts requests per user | Let the requests through, but keep a rough limit in each copy. The shop is more important than exact counting |
| The keys for checking tokens | Use the keys in memory for some hours. Without any key: refuse. Never let somebody in without checking |
| The central place with the rules | Go on with the last rules |

So the question is always: "What is worse, one too many or one too few?"

### Say it in two minutes

> "The gateway does what is the same for all services: who is it, how many requests, where does it go. What depends on the data stays in the services.
>
> The token is signed, so the check needs no database. It lives for 15 minutes.
>
> The biggest danger is a slow service that takes all the places. So each service has a time limit and its own maximum of open requests. Only one level tries again. When there is too much, I refuse the unimportant requests first and early.
>
> There are many copies without any memory of their own. They go on with their last rules if the central place is down."
