# Optional: Short-code generation

Review [code allocation](../01-url-shortener-the-main-line-of-progressive-design.md#5-pressure-1--generating-unique-short-codes) before this exercise.

## 1. Code length

With alphabet size 62 and length $L$, the space is $62^L$. For $N = 1.5 \times 10^{11}$ links over 5 years:

| L | Space | Fill ratio at 5 years |
|---|---|---|
| 6 | $5.7 \times 10^{10}$ | > 100 % — impossible |
| 7 | $3.5 \times 10^{12}$ | ~4 % |
| 8 | $2.2 \times 10^{14}$ | ~0.07 % |

Seven characters is the shortest that fits. Eight is reasonable if you want random codes with almost no retries or more enumeration resistance.

## 2. Random codes with conditional insert

The probability that a new random code hits an existing one is the fill ratio $f = N_{current}/62^L$. Expected attempts per insert is $1/(1-f)$, about 1.04 at the end of 5 years with 7 characters. Each retry is one more conditional insert on one shard, so the cost is negligible. The store **must** offer insert-if-not-exists; "read, then write" has a race in which two creators both see the code free.

## 3. Hash and truncate

Truncating a hash to $b$ bits, the birthday bound says a first collision is expected around $2^{b/2}$ items. For roughly 42 bits (seven Base62 characters) that is ~2 M links — reached in about half an hour at 1 k creates/s. So a collision branch is not an edge case; it is the normal path. Hashing helps only when the product wants "same URL → same code".

## 4. Counter blocks

```text
allocator row: next_block = 1_234_567
CAS(next_block, 1_234_567, 1_234_568)
allocated IDs: [123_456_700_000, 123_456_800_000)
```

- Blocks are never returned; a crash loses at most one block. 100,000 IDs per block at 10 k creates/s spread over ~100 instances means each instance asks roughly once every 1,000 s.
- The allocator must be linearizable (a single-row CAS on a strongly consistent store, or a coordination service such as etcd / ZooKeeper). It is not on the hot path, so its latency hardly matters.
- Fetch the next block when the current one is 80 % used, so allocator blips do not stall creates.

## 5. Avoiding enumeration with a keyed permutation

Sequential integers encode to sequential codes. Apply a bijection $P_k$ on the integer range $[0, 62^7)$ before encoding, for example a few rounds of a Feistel network with a secret key, using cycle-walking to stay inside the range. Bijective means no collisions are introduced; keyed means outsiders cannot predict the next code. This is obfuscation, not access control: anything private still needs authentication.

## 6. Custom aliases

- Restricted alphabet and length; reserved words (`api`, `admin`, `login`) blocked.
- Claimed only by conditional insert; `409` on conflict.
- Aliases share the namespace with generated codes, so either reserve a prefix or length for aliases, or rely on the conditional insert for both.
