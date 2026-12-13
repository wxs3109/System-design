# Optional: deduplication, traps and recrawl

Read after the [main line](../01-web-crawler-the-main-line-of-progressive-design.md).

## 1. Bloom filter sizing

For $n$ items and false-positive rate $p$, bits $m = -n \ln p / (\ln 2)^2$, hash functions $k = (m/n)\ln 2$. For $n = 2\times10^{10}$, $p = 0.01$: $m \approx 1.9\times10^{11}$ bits ≈ 24 GB, $k \approx 7$. Split per shard (host partition) so each shard holds its slice. Bloom filters do not support deletion; rebuild periodically from the URL store.

## 2. SimHash

Build features (for example word 3-shingles), hash each to 64 bits, sum weighted ±1 per bit, take the sign → 64-bit fingerprint. Similar documents differ in few bits. To find fingerprints within distance 3, split into 4 blocks of 16 bits; by pigeonhole at least one block matches exactly; index by each block (4 tables). Boilerplate (navigation, footers) must be stripped first, or all pages of a site look alike.

## 3. Trap heuristics

| Signal | Example | Action |
|---|---|---|
| URL length > 2 KB | Encoded state | Drop |
| Repeated path segments | `/a/b/a/b/a/b/` | Drop |
| Pattern explosion | `/calendar/YYYY/MM` with thousands of variants | Per-pattern budget |
| Host URL growth | 1 M new URLs/day from a small site | Lower host priority, cap |
| Soft 404 | 200 with "not found" body | Fingerprint match against a known 404 page |

## 4. Recrawl intervals

A Poisson change model: if a page changes at rate $\lambda$ and is fetched every $I$, the probability the copy is stale at a random moment rises with $\lambda I$. Under a fixed budget, the optimal policy (Cho and Garcia-Molina) does not simply visit the fastest-changing pages most often; pages that change faster than you can ever keep up with are worth less extra effort than moderately changing ones. Practical rule: interval near $1/\lambda$, weighted by importance, clamped, and revisited when change estimates move.
