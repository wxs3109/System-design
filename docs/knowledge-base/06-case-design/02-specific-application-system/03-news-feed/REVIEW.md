# News Feed: Case Review

The short answer to the [practice](02-news-feed-review-and-practice.md).

| Question | Answer |
|---|---|
| Small network? | One query over posts and follows. Finished |
| Collect when reading? | 58,000 feeds × 200 = 11.6 million looks per second |
| Prepare when writing? | 5,800 posts × 200 = 1.2 million per second, and the reader does not wait |
| 30 million followers? | Do not write into lists. Read the newest posts from the cache and sort them in |
| Next page? | "Older than this time and number", never "skip 20" |
| Post deleted, not followed any more? | Leave it out when reading. The list is only a suggestion |
| Own new post? | The app shows it at once |
| Machine with lists breaks? | Make the lists again |
| Posts deleted by mistake? | Much worse. Copies do not help, only a backup |

If you missed one, read its page in [the design](01-news-feed-progressive-design-mainline.md) again. Three days later, draw everything from memory.
