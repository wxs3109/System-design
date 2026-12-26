# URL Shortener: design review

The short answer to the [practice](02-url-shortener-review-and-practice.md).

| Question | Answer |
|---|---|
| How many? | 1,200 new links and 120,000 clicks per second on average. 90 TB in five years |
| How long is a code? | 7 characters. 6 are too few for 180 billion links |
| How do you make one? | Random. It is the primary key, so a second one with the same code fails. Then try again |
| Who answers the clicks? | CDN, then cache, then the database, which is split by code |
| 301 or 302? | 302 with `max-age=0`. Then we see the clicks and can stop a link |
| Stop a link in one minute? | Change the database and delete the copies. And short times: 25 seconds in the cache and 30 in the CDN |
| Count clicks? | Answer first. Write notes, and add them up every minute |

If you missed one, read its page in [the design](01-url-shortener-the-main-line-of-progressive-design.md) again. Three days later, draw everything from memory.
