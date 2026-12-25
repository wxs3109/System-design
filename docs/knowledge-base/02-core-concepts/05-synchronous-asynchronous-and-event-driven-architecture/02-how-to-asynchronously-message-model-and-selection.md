# How to Design Asynchronous Processing: Choosing a Message Model

Ana's claim is saved. Now other parts of the system must hear about it. Ask two questions: do we *ask* for something, or do we *report* something? And who needs the message, one worker or several teams?

## Commands, events and results

| Kind | Example | Who decides what happens? |
|---|---|---|
| **Command** | `CheckPhotos` for claim 17 | The sender. One receiver does it, or refuses |
| **Event** | `ClaimSubmitted`: claim 17 was submitted | The receivers. There may be none, or five |
| **Result** | Photo check of claim 17: "roof damage" | Nobody. It is saved, so that others can look it up |

A test for the name: `SendWelcomeEmailEvent` is a command in disguise, because the sender already knows what should happen. `UserRegistered` is an event.

It matters when a new team arrives. The fraud team wants to look at every claim. With an event, it subscribes, and nobody else changes anything. With commands, the claim service must learn to send one more.

## Four common mechanisms

| You need | Mechanism | Example |
|---|---|---|
| One worker does each task | Work queue | Check the photos |
| Several teams react, each for itself | Publish and subscribe | Email, repair company, statistics |
| New readers also want the past | Stream | Fraud team reads all claims since January |
| Many steps, with waiting and people | Workflow | Offer, approval, repair, payment |

### Work queues and competing consumers

Twenty workers take tasks from one queue. Each task goes to one of them, so more workers finish sooner.

"One worker" is a goal, not a guarantee. A worker that takes a task gets it for a limited time. If it is slow, the queue gives the task to a second one, and now two are working. So the *result* must be safe to save twice.

Do not let the email service and the statistics read from the *same* work queue. If the statistics service takes a message, the email service does not get it.

### Pub/sub and independent subscriptions

Here each subscriber gets its own copy of every message, and its own progress. If the email service is down for an hour, its messages wait for it. The repair company gets its messages in the meantime.

A new subscription usually starts with new messages. Old ones may be gone. If that matters, use a stream.

### Event streams and partition offsets

A stream is a log that keeps messages for a time that you choose, for example some weeks. Reading does not remove them. Each reader group remembers how far it has come, the **offset**, and can go back.

The log is divided into partitions, and within a group each partition is usually read by one worker. So with 12 partitions, a 13th worker has nothing to do. Order exists only *within* a partition. All messages of claim 17 therefore need the same key, `claim_id`.

### Durable workflows

An insurance case takes weeks: wait for an offer, wait for a person to approve it, remind them after three days, pay. If you build that with queues, the question "where is claim 17 now?" has no simple answer. A workflow engine saves each step and keeps the timers. You tell it what to do if a later step fails, for example "cancel the appointment".

## Push versus pull

- **Pull:** the worker asks for the next messages when it has time. It sets its own speed. This is normal inside a system.
- **Push:** the sender calls the receiver. That suits another company, such as the repair firm, which gets an HTTP call (a **webhook**).

## Broker or database task table?

A **message broker** is a separate service that accepts messages, keeps them and hands them to workers or subscribers. You do not always need one. With five claims per second and one kind of worker, a table of tasks is enough. It has one big advantage: claim and task are saved in *one* transaction.

Change to a broker when several teams subscribe, when there are too many messages for the database, or when you need the history.

## Message contract

Other teams depend on your messages, and you cannot see their code. So treat the format as a promise:

```json
{
  "event_id": "evt_901",
  "event_type": "ClaimSubmitted",
  "schema_version": 2,
  "occurred_at": "2026-08-13T18:00:00Z",
  "aggregate_id": "claim_17",
  "aggregate_version": 1,
  "trace_id": "trace_abc",
  "payload": { "customer_id": "u_7", "photo_count": 4 }
}
```

Each field answers a question of the receiver:

| Question | Field |
|---|---|
| Have I seen this message before? | `event_id`. It stays the same when the message is sent again |
| Which claim is it about, and is a message missing? | `aggregate_id` and `aggregate_version`. After version 1 comes version 2. If you should get every version and 2 is not there, it is late or lost |
| Can I read this format? | `event_type`, `schema_version` |
| Which request started this? | `trace_id` |

`occurred_at` is for people and reports. Do not use it to decide what is newer, because the clocks of two servers differ.

How much belongs into `payload`? Suppose that it contains only the claim number. The email service must then ask the claim service for the details. Two hours later it may get a *newer* state than the one the message was about, or no answer. If the payload contains everything, every subscriber keeps a copy of private data. Send what the receivers need for their work, and the version. Leave out the rest.

## Selection checklist

1. Do we ask for something, or report something?
2. Who needs the message, and does each of them need its own copy?
3. Will somebody want to read old messages?
4. Which messages must stay in order? Use what they have in common as the key.
5. Would a table be enough?
