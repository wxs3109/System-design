# Optional: algorithm and atomic implementation

Compare fixed windows and token buckets, then identify which operations must be atomic.

## 1. Fixed Window and Token Bucket

| Algorithm | Fit | Main Boundaries |
|---|---|---|
| Fixed Window | Coarse-grained Quota such as hours/days | The window boundary can be close to $2L$ in a short time |
| Token Bucket | Rate + Burst for Online API | Requires correct handling of complementation, time and numerical precision |

Sliding Window is smoother but has higher state or computational cost; Leaky Bucket is more like bounded queuing and traffic shaping. The core design does not need to implement all algorithms.

## 2. Token Bucket formula

The bucket capacity is $B$, the replenishment rate is $r$ per millisecond, the old state is $(T_{old},t_{old})$, and the current controlled server time is $t$:

$$
T_{available}=\min(B,T_{old}+\max(0,t-t_{old})r)
$$

If $T_{available} \ge cost$:

$$
T_{new}=T_{available}-cost
$$

Otherwise, deny without debiting. For a positive refill rate, the earliest retry delay in milliseconds is:

$$
retryAfter=\left\lceil\frac{cost-T_{available}}{r}\right\rceil
$$

The empty state is usually initialized to a full bucket, allowing normal bursting of new keys.

## 3. Minimal semantics of atomic scripts

Assume a positive refill rate, a cost between zero (exclusive) and capacity (inclusive), and fractional tokens. A missing key starts full. Run the entire operation atomically at the counter owner:

```text
atomic(counterKey):
    tokens, last = load_or_initialize(counterKey)
    now = max(server_time(), last)
    available = min(capacity, tokens + (now - last) * refillRate)
    if available >= cost:
        remaining = available - cost
        result = ALLOW
    else:
        remaining = available
        result = DENY(retryAfter=ceil((cost - available) / refillRate))
    save(counterKey, remaining, now, ttl)
    return result, remaining
```

## 4. Time and TTL

- Use the owner’s clock, never the client’s clock.
- When the clock moves backward, retain the previous refill timestamp to avoid crediting the same interval twice.
- Token Bucket TTL should cover the time to recover from an empty bucket to a full bucket, with a margin.
- Fixed Window TTL adds a shorter Grace Period to the remaining time of the window.
- Rely on TTL recycling after deleting the Rule, and do not fully scan the Counter in the hot path.

After TTL recycling, Key will appear again from the full bucket. This is semantically explicit and is not suitable for financial amounts that need to be persisted.

## 5. Numerical precision warning

Don't pretend to have solved the accuracy problem by:

```text
refillPerMs = integer(refillTokens * scale / refillPeriodMs)
```

Low rates may be truncated to zero, resulting in never replenishing or dividing by zero when calculating `retryAfter`; advancing `lastRefill` on every request may also continually lose fractional margin. Options include saving the fractional margin, or calculating in numerator/denominator and only normalizing on writeback.

Fixed-point arithmetic still needs explicit bounds on intermediate values. Redis Lua uses double-precision floating-point numbers, so not every integer above $2^{53}$ is exactly representable. Check overflow, rounding and consistency across clients and servers. A larger scale alone does not guarantee accuracy.

Core learning only requires mastering formulas, atomicity, and precision risks, without having to choose the final numerical format.

## 6. Implementation boundaries of Hot Key

The same strict Counter Key must be processed by an authoritative order, therefore:

- Ordinary Shard can only disperse different Keys;
- Pipeline and batching can reduce network costs but cannot eliminate single-key serial boundaries;
- Isolating the Hot Key can protect other tenants and prevent the Key from unlimited expansion;
- Local Token Lease can improve throughput, but will introduce calculable quota overshoot.

Only after the caller defines `maxOvershoot` can you size leases against that bound.

## 7. Stopping point

Explain why refill, check, debit and expiry must be coordinated. What happens if the clock moves backward, the rate rounds to zero or one hot key saturates its owner?
