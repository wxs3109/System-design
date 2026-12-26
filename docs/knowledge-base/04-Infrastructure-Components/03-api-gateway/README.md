# API Gateway

A city library has three services: books, loans and events. Its website uses them, its app uses them, and so do 40 schools with their own programs.

Every service must first ask the same questions. Who are you? Are you allowed in? Are you sending too much? In the beginning, each of the three teams writes this itself. Then one team forgets the check in a new version, and for two days everybody can read who borrowed which book.

So put the questions in one place, in front of all services: an **API gateway**.

```mermaid
flowchart TD
  C[App, website, schools] --> G[API gateway]
  G -->|/books| B[Book service]
  G -->|/loans| L[Loan service]
  G -->|/events| E[Event service]
```

A load balancer asks: *which server* takes this request? A gateway asks: *may this request come in at all*, and which service is it for? Often one product can do both.

## Do you need one?

With one service, no. The service can check for itself, or use a shared library. A gateway is worth it when several services need the same rules, or when other companies use your API.

And remember that every request goes through it. If it is down, everything is down. So run several copies of it, and change its rules in small steps.

## What is suitable for central enforcement?

The gateway should do what is **the same for all services** and what it can decide **without business data**:

| In the gateway | In the service |
|---|---|
| Is the sign-in token valid? | Is this loan *yours*? |
| Has this school sent too many requests? | Can this book be borrowed twice? |
| `/loans` goes to the loan service | How much is the fee for a late book? |
| Is the request larger than 1 MB? | Is this event already full? |
| Write down who called what | Undo a loan when something failed |

Why not put the late fee into the gateway? It would work. But then the loan team must change the gateway for every new rule, and so must the other teams. Soon nobody dares to touch it.

**Large files do not go through it.** A school wants to upload a 2 GB film of a reading. The gateway and the service check the permission and hand out a [short-lived upload address](../../03-data-and-storage/06-large-object-and-object-storage/README.md). Then the film goes directly to the object storage.

### Limits for each caller

One school has a mistake in its program. It asks for the same list 500 times per second, and the website becomes slow for everybody. So the gateway counts for each caller:

- **Rate limit:** at most 20 requests per second for each school. More get the answer `429 Too Many Requests`.
- **Quota:** at most 100,000 requests per day, because that is what the school pays for.

How the counting works is in the [rate limiter case](../../06-case-design/01-common-basic-system/04-rate-limiter/README.md).

### Do not let it repeat everything

A request to the loan service gets no answer in time. Should the gateway send it again? "Show my loans", yes, once. "Borrow this book", no. The first try may have worked, and only the answer was lost. Only the loan service can know this, with a [key for each request](../../02-core-concepts/06-idempotency-retry-and-deduplication/README.md).

## Authentication, authorization and identity propagation

Two words look alike. **Authentication** asks: who are you? **Authorization** asks: may you do this?

Ana opens her loans in the app:

1. The app sends her token. It was made and signed at the sign-in, and it says: user 7, may read loans, valid until 15:00.
2. The gateway checks the signature and the time. It can do this alone, without asking anybody.
3. It passes the request on and adds the header `X-User-Id: 7`.
4. The loan service reads the header and looks for the loans of user 7.

There are two traps.

**A false header.** What if somebody sends `X-User-Id: 7` from outside? The gateway must delete this header from every request that comes in, and only then write its own. And the loan service must not be reachable from outside in any other way.

**The gateway knows only half.** Ana sends `GET /loans/991`. Her token says "may read loans", so the gateway lets her in. But loan 991 belongs to Ben. The gateway cannot know this. The loan service must look: does loan 991 belong to user 7? If this check is missing, everybody can read everything by counting up the number. It is one of the most common security mistakes in APIs.

What does the signed token cost? If Ana's account is blocked at 14:30, her token still works until 15:00. So let tokens live only for some minutes, and get a new one after that.
