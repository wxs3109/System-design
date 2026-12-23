# CAP and Consistency Models

For each operation, identify the data, the invariant, the observer and the permitted delay. State which requests must fail rather than violate that contract.

In a social feed, the authoritative post must survive the promised failures. The author needs immediate read-your-writes, while followers can wait a few seconds. A like must be unique even if the displayed count lags.

## Consistency lessons

1. [Defining the Object and Scope of Consistency](01-first-define-the-object-and-scope-of-consistency.md)
2. [CAP, Network Partitions and PACELC](02-cap-partition-and-pacelc.md)
3. [Consistency Models and Session Guarantees](03-consistency-model-and-session-guarantee.md)
4. [Replication, Quorums and Conflict Resolution](04-replication-quorum-and-conflict-handling.md)
5. [Transaction Isolation and Distributed Consistency](05-the-boundary-between-transaction-isolation-and-distributed-consistency.md)
6. [Consistency Decisions and Verification by Case](06-case-decision-matrix-and-verification-checklist.md)

## Choose a guarantee

```mermaid
flowchart TD
    S{Can conflicting writes merge?}
    S -->|No| A[Require authority]
    A -->|Available| W[Conditional write]
    A -->|Unavailable| R[Reject or defer]
    S -->|Yes| M[Record versioned changes]
    M --> C[Resolve conflicts]
    W --> V[Verify outcome]
    R --> V
    C --> V
```

For example, confirm a seat only through the inventory authority. If it is unreachable, show an explicitly stale map or offer a waitlist without promising ownership. A search index can lag behind if readers still get authoritative visibility checks.

## Common misconceptions

- **CAP is not an arbitrary choice of two features.** During a partition, a replicated service cannot guarantee both linearizability and a valid response to every request at a non-failing node.
- **CP and AP apply to operations.** Browsing and confirming payment need not behave alike.
- **Eventual consistency is not a deadline.** Specify convergence assumptions, conflict rules, permitted anomalies, a freshness target and repair.
- **Quorum overlap is not a complete protocol.** $R+W>N$ establishes intersection for a fixed replica set, not version selection or safe membership changes.
- **Isolation does not guarantee fresh replica reads.** Check the transaction and the read path separately.

## Applying the model to a case

Identify which views can be rebuilt, bound the scope of coordination and define normal session behavior. For each partition or timeout, say what the caller sees and how the system resolves unknown results, duplicates, out-of-order delivery and deletions. Test each promise under failure.
