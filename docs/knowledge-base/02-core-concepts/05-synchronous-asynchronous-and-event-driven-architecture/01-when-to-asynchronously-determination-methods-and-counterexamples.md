# When to Use Asynchronous Processing

After a storm, Ana reports a broken roof in her insurance app and adds four photos. The service has to do five things:

| Step | Time |
|---|---:|
| Save the claim and its photos | 0.2 s |
| Check the photos for damage | 90 s |
| Tell a repair company | 2 s |
| Send an email | 1 s |
| Update the statistics | 0.3 s |

If Ana waits for all of them, she waits more than 90 seconds. And if the email service is down, the app shows an error, although her claim may be saved already. Which steps must be finished before the app may say "We have received your claim"?

Only the first. The others can follow, because nobody promised them yet. That is the condition for asynchronous work: the business can say **accept now, complete later**. A queue cannot make an unacceptable intermediate state safe.

## Synchronous and asynchronous responses

| Question | Synchronous | Asynchronous |
|---|---|---|
| What does "OK" mean? | The work is done | The request is saved. Work remains |
| A later step is slow | Ana waits | Ana does not notice, but the result comes later |
| A later step fails | Ana sees an error | *Somebody else* must notice and repair it |
| What must you build? | A time limit and safe retries | The same, plus status, order, waiting work and repair |

The third row is the real price. The error does not disappear. It only happens when nobody is looking.

## When deferring work helps

### Work outside the success boundary

Ask of each step: *if it takes 30 more seconds, should Ana's request fail?* For the statistics the answer is no. So it does not belong before the reply.

### Long-running tasks

Nobody keeps a connection open for 90 seconds in a train. Save the job, return its number, and let the app ask later.

### Recoverable traffic spikes

After the storm, 200 claims arrive per second, but only 80 per second can be checked. The queue grows by $200-80=120$ per second. That works if the storm ends and the system can catch up. If 200 is the new normal, a queue does not help. It only fills up later. The [fourth lesson](04-runtime-correctness-ordering-backpressure-retry-and-observability.md#backpressure-and-backlog-drain-time) calculates how long catching up takes.

### Independent reactions to one fact

Email, repair company and statistics do not need each other. Each can react to "claim submitted" on its own, and a failure of one does not stop the others.

### Independent scaling and failure isolation

Checking photos needs expensive machines, and saving claims does not. With a queue between them, each part gets the machines that it needs. If the check is down for ten minutes, Ana can still report her roof.

## When to keep work synchronous

- **The answer is the decision.** "Is this password correct?" cannot be answered with "we will see".
- **The caller needs the result now.** If the next screen shows the price, the price must be calculated first.
- **It is fast and rare.** An internal tool with ten requests per hour does not need a queue that somebody has to operate.

## Choosing the synchronous boundary

Sort the steps into three groups:

| Group | Question | Ana's claim |
|---|---|---|
| Core facts | What must be saved before we say "received"? | Claim, photos, and the note that work remains |
| Derived results | Can we calculate it again? | Result of the photo check, statistics |
| Effects outside | Can we repeat it without harm? | Email, order to the repair company |

The first group is synchronous. The second is easy to defer: if it is lost, calculate it again. The third needs the most care, because an email cannot be taken back.

Also promise a time for the deferred part, for example: "On a normal day, 99% of photo checks are finished within ten minutes." After a storm you cannot keep this promise, so decide what you tell Ana then.

## Reporting job status

"Received" is only half an answer. Ana will ask: and now? The service returns a number at once:

```http
HTTP/1.1 202 Accepted
Location: /claims/c_17
Retry-After: 30
Content-Type: application/json

{ "claim_id": "c_17", "status": "PENDING" }
```

`202` means "accepted, not finished". The app asks `/claims/c_17` from time to time, or gets a message when the status changes.

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> RUNNING
    RUNNING --> SUCCEEDED
    RUNNING --> RETRYING: temporary failure
    RETRYING --> RUNNING
    RUNNING --> FAILED: final failure
    PENDING --> CANCELLED: withdrawn in time
```

Each arrow answers a question that a user will ask:

- **"Is it still working?"** A temporary failure leads to `RETRYING`. The app still shows "in progress", not an error.
- **"What went wrong?"** `FAILED` comes with a reason and a next step: "Photo 3 cannot be opened. Please send it again."
- **"I pressed twice. Do I have two claims now?"** The app sends the same key with both requests and gets the same number back.
- **"Can I stop it?"** Here only before the work starts for the first time. Say so in the app.

Decide also how long finished jobs can be looked up. After that, the answer is "unknown number", which must not look like a failure.

## Asynchronous processing checklist

- Which steps does the reply have to wait for, and why?
- What is saved when we say "received"?
- How does the user see progress, success and failure?
- Who notices a step that never finished?
- After the largest expected peak, can the workers catch up?
