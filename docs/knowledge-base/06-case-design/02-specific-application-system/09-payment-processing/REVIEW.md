# Payment Processing: case review

The short answer to the [practice](02-payment-processing-review-and-practice.md).

| Question | Answer |
|---|---|
| Traffic? | 12 per second, 120 at most. One database. Being right is the problem |
| Card number? | Never with us. Only a token |
| No answer? | Unknown. Ask again with the same number. Mia sees "we are checking" |
| Mia clicks twice? | One open or paid payment for each order |
| News twice? | The status goes only forward. The second call changes 0 rows |
| Is the news real? | Check the signature |
| 80 = 76 + 4? | Three lines: +80, −76, −4. Together zero |
| Refund? | New lines: −80, +76, +4. Nothing is deleted |
| Company down? | New payments go to B. Open ones stay at A |
| Unknown mistakes? | Compare with the company's list every night |

If you missed one, read its page in [the design](01-payment-processing-progressive-design-mainline.md) again. Three days later, draw everything from memory.
