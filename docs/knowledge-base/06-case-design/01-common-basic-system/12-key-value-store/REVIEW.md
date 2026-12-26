# Key-Value Store: case review

The short answer to the [practice](02-key-value-store-review-and-practice.md).

| Question | Answer |
|---|---|
| How many machines? | 100 TB × 3 copies ÷ 4 TB = 75. Then check the work, too |
| Key → machine? | Hash → one of 4,096 partitions → table → three machines in three zones |
| Add a machine? | Only its own part moves, about 4 TB |
| When is it "saved"? | Two of three wrote it to their log |
| How does a read see it? | It also waits for two. One of them has it |
| A zone is cut off? | Stand-ins take the writes, or an error. The team chooses |
| Two versions? | Newest wins (one change is lost), or keep both and the shop puts them together |
| Delete? | Write a mark. Otherwise the old value comes back |
| Machine away for minutes? | Notes. For hours: compare. For ever: rebuild from many machines |
| Very popular key? | Remember it for a second in the client |

If you missed one, read its page in [the design](01-key-value-store-the-main-line-of-progressive-design.md) again. Three days later, draw everything from memory.
