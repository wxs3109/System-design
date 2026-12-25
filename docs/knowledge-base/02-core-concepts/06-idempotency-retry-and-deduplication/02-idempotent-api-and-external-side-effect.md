# Idempotent APIs and External Side Effects

## What makes a request idempotent?

An operation is **idempotent** if doing it twice has the same effect as doing it once. Setting the volume to 5 is idempotent. "One step louder" is not.

| Request | Idempotent? | Why |
|---|---|---|
| Set the address of user 42 to X | Yes | The second time, it is X already |
| Delete user 42 | Yes | Gone is gone, even if the second answer is `404` |
| Add 100 to the balance | **No** | Each time adds 100 |

"Create a payment" is like the last row, so you must build it yourself. The rest of this lesson does that.

## Scope the key to one intent

The app creates a random key *before* the first attempt and saves it on the phone, so that it survives a restart:

```http
POST /payments HTTP/1.1
Idempotency-Key: 01J5M7...
Content-Type: application/json

{"order_id": "order-123", "payee": "shop-7", "amount": 5000, "currency": "CAD"}
```

The amount is in cents, so this is 50 dollars.

One key stands for one *intent*. Ana presses twice because nothing happened: the same intent, the same key. She buys the same thing again next week: a new intent, a new key.

Could you use "customer + amount" as the key instead? No. Two coffees on the same morning would become one.

On the server, a key is valid only for the user who sent it. Otherwise, somebody who guesses Ana's key gets to see her payment. So the unique rule covers `(user, operation, key)`, and the server checks the sign-in first.

## Bind the key to a request fingerprint

An app has a bug and uses the same key for a payment of 50 and, later, one of 80. If the server looks only at the key, it answers the second one with "success", although only 50 were paid.

So save a **fingerprint** with the key: a hash of the fields that matter, such as order, payee, amount and currency. Leave out what changes with each attempt, such as the time. Same key and same fingerprint: return the saved result. Same key and another fingerprint: refuse, for example with `409`.

## Claim the key atomically before writing

Ana presses twice very quickly, and the two requests reach two servers:

| Server 1 | Server 2 |
|---|---|
| Is the key there? No | |
| | Is the key there? No |
| Creates a payment | Creates a payment |

"Look, then write" is not safe. Let the database decide: both servers *insert* the key, and a unique rule lets only one succeed. All in one transaction:

```pseudocode
begin transaction
claimed = insert_if_absent(user, key, fingerprint)
if claimed == 0:
    rollback
    return saved_result(user, key, fingerprint)

insert payment (id, order, amount, status = PENDING)
insert outbox row (charge this payment)
save the reply "202, payment p_9 is pending" with the key
commit
return the reply
```

Look at what this protects:

- **A crash before the commit** leaves nothing behind. The next attempt starts clean.
- **A crash after the commit** leaves everything, including the reply. The next attempt gets it.

Keep the keys at least as long as an app may still retry, for example some days.

Notice the word `PENDING`. This code has *created* a payment. It has not charged anybody yet.

## External side effects

The money is moved by a payment provider, another company. Its system cannot be part of our transaction. So there are two links, and each needs its own protection:

| Link | Key | Protected by |
|---|---|---|
| App → our service | Chosen by the app | Our unique rule |
| Our service → provider | Our payment number `p_9` | The *provider's* promise |

A worker reads the outbox row and calls the provider with `p_9`. The call times out. What now?

1. **The provider promises to charge once per key,** and still remembers the key: send it again with `p_9`.
2. **It does not, but you can ask for the status:** ask, and wait until the answer is final.
3. **Neither:** mark the payment as `UNKNOWN` and let a person compare it with the provider's list. Do not charge again.

Read in the provider's documentation what is promised, and for how long. Many forget keys after a day or so.

## Design checklist

- Who creates the key, and does it survive a restart of the app?
- What happens if the same key comes with other content?
- Are key, business data, outbox row and reply saved in one transaction?
- For each outside company: what does it promise about repeated calls, and for how long?
- Who looks after payments that stay `PENDING`?
