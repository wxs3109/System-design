# Optional: Waiting Room and Fairness

Review [admission control](../01-ticket-booking-progressive-design-mainline.md#9-pressure-100000-hold-attempts-per-second-on-a-few-thousand-seats) before this exercise.

## 1. Queue policies

| Policy | Behaviour | Trade-off |
|---|---|---|
| Pure FIFO from arrival | Earliest arrival first | Rewards bots and fast networks; arrival at T−1 s beats T+1 s |
| Randomized pre-queue | Everyone present before T+0 gets a random position; later arrivals FIFO after | Removes the click race; feels less "fair" to early arrivals |
| Lottery / registration | Register in advance, draw winners | No spike at all; slower sale |

Whatever the policy, publish it and apply it server-side.

## 2. Mechanics

- Position assignment uses an atomic counter or a random draw stored with the account; refresh or new tabs return the same position.
- The client polls a position endpoint served from cache/edge every 10–30 s; millions of waiting users cost little.
- The admitter moves a "now serving" pointer forward at the configured rate; users at or below the pointer receive an **admission token**: signed (for example HMAC or JWT), containing user, event, issue and expiry time, single-use for the session.
- The gateway verifies tokens without calling the waiting room (stateless verification), so the waiting room is not on the booking hot path.
- If the admitted user does not act within the token lifetime, the slot is lost; the admitter compensates by admitting slightly more than the target when abandonment is observed.

## 3. Rate control

Admission rate is a feedback loop: raise it while hold P99 and inventory errors are healthy; lower it when they degrade; stop when the inventory read model reports sold out, and tell the remaining queue.

## 4. Auditing fairness

Log position assignments, admissions and token use. After the sale, verify that admissions followed position order and that no account held multiple positions. This is what makes "fair" a checkable claim rather than a promise.

## 5. What it does not solve

Bots that look like humans still get positions. The waiting room only guarantees bounded load and consistent ordering; identity and purchase limits address abuse.
