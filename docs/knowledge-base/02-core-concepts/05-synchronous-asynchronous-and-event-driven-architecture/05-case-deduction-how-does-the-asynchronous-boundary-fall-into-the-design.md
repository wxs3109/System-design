# Choosing Asynchronous Boundaries for Feeds, Payments and Media

Three cases, and always the same questions: what is saved when we answer, what may come later, and how can the user tell the difference?

## News Feed: fan-out on write

You know the [idea](../00-how-to-use-core-concepts.md#news-feed-when-to-defer-distribution): save the post, answer, and write the followers' feeds in the background. Now look at the background work itself. An author has 200,000 followers.

### Synchronous acceptance

The post and its outbox row are saved in one transaction. The author gets the post's number and sees it on her own profile at once, because her profile reads the posts directly from the primary copy.

### Asynchronous distribution

One task "write 200,000 feeds" is a bad task. If the worker crashes after 150,000, it starts again from the beginning. So a coordinator cuts it into batches:

```mermaid
flowchart LR
    E[Post created] --> C[Coordinator] --> Q[200 batches of 1,000] --> W[Workers] --> F[Feeds]
```

If a worker crashes now, only its current batch is repeated. That does no harm: a unique key on `(user_id, post_id)` keeps each post in each feed once.

Then measure the time from "saved" until 99% of the feeds have the post. See [Asynchronous Index Version](../../06-case-design/02-specific-application-system/03-news-feed/04-asynchronous-index-version-news-feed/README.md), [Write-time Distribution Version](../../06-case-design/02-specific-application-system/03-news-feed/05-fan-out-on-write-news-feed/README.md) and why a feed entry [stores the follow ID](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/04-home-page-reading-and-feeditem.md#why-store-the-follow-id).

## Payment: defer receipts, not confirmation

A customer pays 50 euros. Sort the steps:

| Step | Before "paid"? | Why |
|---|---|---|
| Confirm the charge with the provider | Yes | Otherwise "paid" may be false |
| Save status and ledger entry | Yes | Otherwise nobody knows about it |
| Receipt by email | No | One minute later is fine |
| Bonus points, statistics | No | They can be repaired |

Before the call, the service saves the payment as `PENDING`, with its own number, and sends this number to the provider. If it crashes, it still knows what to ask for.

If the provider does not answer, the honest status is neither "paid" nor "failed" but "we are checking". It is saved as `UNKNOWN`. The service asks the provider about the same payment number until it knows. It does not start a new charge.

Once the charge is confirmed, save three things in one transaction: status, ledger entry and an outbox row `PaymentSucceeded`. Receipt, points and statistics react to that event. If the email service is down, the payment is still correct, and the customer finds the receipt on the order page.

Do not send `PaymentFailed` after a timeout. Send it only when the provider has said no.

## Image upload and processing

Ana adds a photo to her claim. It must be checked for viruses and scaled down before anybody else sees it.

### When the media record exists

Her phone uploads the file directly to the object storage. Then it calls "finished". Only now the service looks whether the file is really there and complete, and saves the record `PENDING` *and* the task in one transaction. If the phone calls "finished" twice, it gets the same record.

Why not earlier? If the record existed from the beginning, each interrupted upload would leave a photo that never becomes ready. Now such an upload leaves only a file without a record. "Finished" is accepted only on the same day, and a job deletes files that still have no record two days later.

```mermaid
stateDiagram-v2
    [*] --> PENDING: file is there, task saved
    PENDING --> PROCESSING: worker starts
    PROCESSING --> READY: check passed
    PROCESSING --> REJECTED: virus found
    PROCESSING --> PENDING: temporary failure
    PROCESSING --> FAILED: too many attempts
```

`REJECTED` and `FAILED` are different on purpose. The first is an answer: this photo is not allowed. The second means that *we* could not find out.

### Make each step recoverable

Two workers may process the same photo, because the first was slow and its time ran out. At the end, one step saves the result, but only if this worker still owns the task. So the late one changes nothing.

### Choose a visibility policy

What do others see until then?

- **Wait:** the claim appears only when all photos are ready. Simple, but slow.
- **Placeholder:** the claim appears at once, with "photo is being checked". Fast, but every screen must know this state.

In both cases, nobody but Ana may see a photo that has not been checked.

## What an asynchronous design must explain

These sentences sound finished. Ask back:

| Claim | Ask back |
|---|---|
| "The queue absorbs the peak." | How long until it is empty again? |
| "It is much faster now." | The reply, or the result? |
| "Delivery is exactly once." | Also for the email? |
| "We retry failures." | Also those that will never succeed? |
| "Errors go to the dead-letter queue." | And who looks into it? |
| "It is eventually consistent." | What does the user see until then? |

## Copyable case design template

Filled in for the photo check. Use the same rows for your own [case](../../06-case-design/README.md):

| Question | Photo check |
|---|---|
| Why not synchronous? | In our load test, one photo takes up to 90 seconds |
| Saved before the reply | Photo record and task |
| Command or event? Which mechanism? | Command, in a work queue |
| Key and order | `photo_id`. No order between photos |
| Twice? | Result accepted only from the current owner |
| Failure | Five attempts, then `FAILED` and an alarm |
| Capacity | Measured: 320 photos per second. Normally 80 arrive per second: 20 claims with four photos each |
| What the user sees | "Being checked", then the photo or a reason |
| Alarm | Oldest photo waits for more than ten minutes |

## Review questions

For your design, what survives a crash just after the reply? How would you find work that never started?
