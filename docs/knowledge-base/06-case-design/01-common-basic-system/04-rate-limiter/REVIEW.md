# Rate Limiter: design review

## Pressure and response

| Pressure | Mechanism and limit |
|---|---|
| The gateway scales from one instance to many | Use a shared regional counter. Independent buckets multiply the allowance. |
| Two callers compete for the last token | Refill, check and debit atomically at the counter owner. Only one request can spend that token. |
| Decision traffic exceeds one owner | Shard by counter key. Distinct counters can progress in parallel. |
| One strict key saturates a shard | Isolate the key and shed excess load locally. Splitting its budget requires a different accuracy contract. |
| The shared check times out | Apply the route’s declared failure policy. A timeout does not prove that the debit failed. |
| Rules change at runtime | Publish immutable snapshots. Keep counter identity stable unless a quota reset is intentional. |

## Test the guarantee

Start with one token and issue two simultaneous checks with no refill. Expect one allowance. Now lose the successful reply: a new check can charge again unless the service deduplicates decisions.

## Further practice

- [Case assumptions](README.md)
- [Design walkthrough](01-rate-limiter-the-main-line-of-progressive-design.md)
- [Review and practice](02-rate-limiter-review-and-practice.md)
- [algorithm and atomic implementation](optional/optional-algorithm-and-atomic-implementation.md)
- [rules and interface semantics](optional/optional-rules-and-interface-semantics.md)
- [When to extend the design](PARKING-LOT.md)
