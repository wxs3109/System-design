# State Machine, Compensation and Reconciliation

A Boolean success flag cannot distinguish a declined payment from an unanswered request. Persist intermediate states so recovery can decide what to do after a timeout or late callback.

## Why do we need a state machine?

A provider can return a definitive result or leave the payment service unsure whether the charge completed:

```mermaid
flowchart LR
  CREATED --> PROCESSING --> SUCCEEDED
  PROCESSING --> FAILED
  PROCESSING --> UNKNOWN
  UNKNOWN --> SUCCEEDED
  UNKNOWN --> FAILED
```

A timeout leaves the outcome unknown. Marking it `FAILED` and offering a new payment can cause a second charge.

For each transition, specify its actor, preconditions and idempotency key. Distinguish terminal and recoverable states. Define how to handle timeouts, late callbacks and illegal transitions.

## Conditional state transition

```sql
UPDATE payments
SET state = 'SUCCEEDED', provider_txn_id = :txn
WHERE payment_id = :payment_id
  AND state IN ('PROCESSING', 'UNKNOWN');
```

Treat this statement as one step in a local transaction. If exactly one row changes, insert balanced ledger entries and a success outbox row, then commit all three changes together. Roll back on error. For zero rows, compare the recorded result with the provider transaction. Guard failure callbacks too, so a late failure cannot overwrite `SUCCEEDED`.

## Designing compensation for each Saga step

Each Saga step defines at least:

| Content | Questions |
|---|---|
| Forward action | Which change does the step commit? |
| Idempotency key | What prevents a retry from repeating the effect? |
| Compensation | Which action restores the invariant after a later failure? |
| Retry policy | Which errors are retried and how often? |
| Terminal failure | Who will handle it after permanent failure? |
| Audit data | What evidence establishes the outcome? |

Compensate in reverse dependency order where possible. A refund or cancellation creates a new record and may not recover every cost.

## Reconciliation after missed events

Even with an outbox, retries and idempotent consumers, records can diverge:

- The external system succeeds but the callback is permanently lost;
- A bug marks an event as processed without applying its effect;
- Manual operations bypass normal processes;
- Two systems restore to different points in time;
- Long-term failure exceeds the message retention period.

Compare independent records at a common cutoff. Queue discrepancies for review or repair and retain evidence of every decision.

| Local record | Comparison source |
|---|---|
| Payment ledger | Provider settlement file |
| Authoritative posts and eligible follow relationships | Timeline and feed entries |
| Object metadata | Stored object inventory |

## Making reconciliation reliable

- Scan incremental windows or shards with stable cursors and checkpoints.
- Make repairs idempotent and rate-limit them to protect live traffic.
- Record discovery time, discrepancy type, repair outcome and manual decisions.
- Support dry runs and verify a sample before enabling automatic repair.

Case: [News Feed Observability and Recovery](../../06-case-design/02-specific-application-system/03-news-feed/08-resumable-production-version-news-feed/12-observability-and-recovery.md).

## Payment confirmation and recovery

```mermaid
flowchart TD
    A[Persist intent] --> B[Contact provider]
    B -->|Confirmed| C[Post ledger entry]
    B -->|Declined| D[Record failure]
    B -->|Timeout| E[Mark unknown]
    E --> F[Query or await callback]
    F -->|Confirmed| C
    F -->|Declined| D
    F -->|Unresolved| G[Reconcile and review]
```

Both confirmation paths must share the same idempotent ledger transition. While the outcome is unknown, show a pending status and a query link. Define when reconciliation or manual review takes over and what evidence permits a retry.

## Double-entry postings and verified callbacks

A payment's state says what happened to one payment. It does not say how much you owe each party today. A ledger answers that, and its entries can be checked.

### Record both sides of every event

An **account** is a named running total, such as "money the card processor owes us" or "money we owe River charity". Each event creates one ledger transaction with two or more **postings**. A posting adds a signed amount to one account. The postings of a transaction must sum to zero in each currency.

In this example, a positive amount means something we hold, are owed or have spent. A negative amount means something we owe or have earned. Accountants call the two sides debit and credit.

Store amounts as integers in the currency's smallest unit, with a currency code: USD 40.00 is `4000`. Binary floating point cannot represent many decimal amounts exactly. Not every currency has two decimals; the yen has none. When a fee does not divide evenly, round once and give the remainder to one side. A 2.9% fee on 1,050 cents is 30.45, so charge 30 and pass on 1,050 − 30 = 1,020.

### Worked example: a donation, a fee and a refund

A donor gives USD 40.00 to River charity through our site. The card processor keeps a fee of USD 1.20, which our site has agreed to absorb. Later the donor asks for the money back. The processor pays back the full amount, takes it from what it owes us and keeps its fee.

| Account | Donation | Refund | Balance |
|---|---|---|---|
| Processor owes us | +3,880 | −4,000 | −120 |
| Processing fees paid | +120 | 0 | +120 |
| Owed to River charity | −4,000 | +4,000 | 0 |
| **Sum** | **0** | **0** | **0** |

After the refund we owe the charity nothing, we owe the processor 120 cents, and the fee is our cost. A single "donation refunded" status would hide that cost. A fee that your own platform keeps works the same way: post it as a negative amount to a "fees earned" account.

### Never edit, add a reversal

Do not update or delete a posting. If a USD 9.00 donation was posted to the wrong charity, add a transaction with the opposite signs, then post the correct one. Link both to the original and record why. The history shows the mistake, the correction and when each happened.

Write all postings of a transaction in one database transaction, and reject it if the sum is not zero. Put a unique constraint on the event that caused it, such as `(donation_id, 'captured')`, so a retry cannot post it twice.

The zero check catches a missing side or a wrong amount on one side. It does not catch a balanced entry to the wrong account, or an event that was never posted. Those need [reconciliation](#reconciliation-after-missed-events) against the processor's records.

### Verify a callback before trusting it

A callback, or webhook, arrives at a public URL, so anyone could send "donation succeeded". Many providers sign callbacks with a secret shared with you. They compute a keyed hash (HMAC) of a timestamp and the request body, and send it in a header. Someone without the secret cannot produce the right value.

1. **Verify the signature** over the timestamp and the **raw bytes** of the body, before parsing. Parsing and re-encoding JSON can change spaces or field order, and then the hash no longer matches. Use a constant-time comparison.
2. **Check the timestamp.** Reject a callback outside a short allowed window, so a copied request cannot be replayed much later.
3. **Match the payment.** The payment, amount and currency must agree with your record.
4. **Record the provider's event ID** under a unique constraint on `(provider, event_id)`. If it already exists, return a success response (2xx) and do nothing more.
5. **Apply the change** through the same [conditional transition](#conditional-state-transition) as every other path. Post the ledger entries only if that update changed the row.
6. **Commit steps 4 and 5 together, then return success.** If you crash before the commit, a provider that retries will deliver the event again.

Steps 4 and 5 protect against different things. The event ID stops the same event from being processed twice. The conditional transition handles two *different* events that report the same success, or a late "pending" event after success.

### When a full ledger is too much

If you never hold or owe money, a payment status and the processor's reports may be enough. Like counts and page views do not need balanced postings. Use a ledger when several parties have a claim on the same money and you must explain every balance.

## Payment recovery metrics

- Time spent in each state and age of the oldest unfinished operation;
- Counts of operations in `UNKNOWN`, `COMPENSATING` and `MANUAL_REVIEW` where applicable;
- Callback latency, duplicate callbacks and invalid transitions;
- Compensation success rate and number of retries;
- Discrepancy rate, age and repair backlog;
- The difference between the ledger and external settlement amounts.

## The cost of recoverable workflows

State machines, compensation, and reconciliation add table, event, worker, and operational costs, but they turn inevitable partial failures into observable, recoverable business states. For payment, inventory, and customer data platforms, this is more realistic than pursuing one “magic atomic transaction” that covers all systems.
