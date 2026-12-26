# Logs: why did it happen?

The metrics say: the payment service has errors since 19:12. Now you want to know what went wrong. The program has written it down. But the 60 machines write 30,000 lines per second.

## A line that can be found

This is how many programs write:

```text
Error while paying for Mia Berg, order 551, took 9 sec!!
```

A person can read it. But now try to find "all orders that took more than 5 seconds". This is hard, because each programmer writes the time in another way.

So write **fields**:

```json
{"time": "19:14:02.310", "level": "error", "service": "payment",
 "event": "charge_failed", "order": 551, "took_ms": 9120,
 "reason": "no_free_connection", "request": "a7f3"}
```

Now you can ask: `event = charge_failed`, count by `reason`. The answer: 1,900 times `no_free_connection`, and 3 times something else. So you know where to look.

The most important field is the last one. When a request arrives at the first service, it gets a number, `a7f3`. Each service **passes it on** and writes it in each line. So a search for `a7f3` shows the whole story of one order, from all services in the right order:

```text
19:13:53.1  gateway   request a7f3 begins
19:13:53.2  order     order 551 created
19:13:53.2  payment   waiting for a connection
19:14:02.3  payment   charge_failed, no_free_connection
```

Show the number to the customer as well: "Something went wrong. Number a7f3." If Mia calls, you find her case at once.

What does not belong in a line: names, card numbers, passwords. See [having less](../02-encryption-and-key-management/04-data-classification-tokenization-and-masking.md#not-in-the-logs-and-not-for-ever).

## Sampling and volume control

30,000 lines per second with 500 bytes each are 1.3 TB per day. This is often more expensive than the pizza service itself. And 99 of 100 lines say "everything is fine".

- **Keep all errors**, and of the good requests only 1 of 100. Decide by the *request number* and not by the line. Then you have either the whole story of a request, or nothing. Half a story does not help.
- **Say it in the line**: `"sampled": 100`. Then everybody knows that this line stands for 100. Otherwise somebody will count the lines and be wrong. (For counting, use the metrics.)
- **Keep them for different times.** 7 days for quick searching, and 90 days in cheap storage.
- **The same error a thousand times per second?** Write the first few, and then "and 58,000 more".

And the log must never stop the program. If the log system is slow, throw lines away and count how many. A pizza is more important than a line about it.
