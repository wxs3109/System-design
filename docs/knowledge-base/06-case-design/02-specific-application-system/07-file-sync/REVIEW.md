# File Sync: Case Review

The short answer to the [practice](02-file-sync-review-and-practice.md).

| Question | Answer |
|---|---|
| Where? | Content in object storage, facts in a database |
| Order? | First the content, then the new version |
| Broken upload? | Pieces of 4 MB. Only the missing ones are sent |
| Small change? | Only pieces with a new fingerprint |
| What is new? | A diary for each folder. The device asks "after 117?" |
| Within 15 seconds? | An open connection and a short bell. If it gets lost, the device asks by itself after some minutes |
| Two changes? | "Based on version 7." The first gets 8, the second becomes a copy |
| Stop sharing? | The database is asked each time. Signed addresses live for 50 seconds. What he has, he has |
| Deleted? | Pieces stay for 30 days, and longer if another file uses them |

If you missed one, read its page in [the design](01-file-sync-progressive-design-mainline.md) again. Three days later, draw everything from memory.
