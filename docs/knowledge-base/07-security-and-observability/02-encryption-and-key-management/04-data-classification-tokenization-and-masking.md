# Having less

The doctor's office also has a small shop, and patients pay by card. Where are the card numbers?

## One number in nine places

Somebody looks for them, and finds the card number of one patient in nine places: in the order, in the invoice, in the backup, in the statistics, in the search, in a log, in an e-mail to the support, and in two test systems. All nine have to be protected. A thief needs only the weakest one.

It is easier to have the number in **one** place. A small, strongly protected service saves it and gives back a substitute:

```text
4111 1111 1111 1234   →   tok_7f3a
```

`tok_7f3a` is a **token**. It is a random name. It cannot be calculated back, because there is no key. Only the small service knows which number belongs to it.

The order, the invoice and the statistics save `tok_7f3a`. This is enough for them: the same card has the same token, so "how many orders with this card?" still works. If somebody steals the statistics, he has no card number.

Only when money is taken, the small service uses the real number. Usually, the payment company does this for you. Then the real number never even comes to your servers, and that is the best solution.

For people, a **part** is often enough. The support sees `•••• 1234`. With that, one can ask the patient: "Is it the card that ends with 1234?"

So for each field, ask first: *Do we need it at all? Does this program need the real value, or only something to compare, or only the last four digits?*

## Not in the logs, and not for ever

Most data gets into the logs without anybody wanting it. A programmer writes `log("request failed", request)`, and the whole request is in the log, with the name, the illness and the password. The logs are copied to a different system, and half of the company can search in them.

"Please be careful" does not help. So turn it around: the logging function writes only fields that are **on a list**, such as `order`, `status` and `time`. Everything else becomes `[removed]`. A new field is not in the log until somebody allows it.

**And when does it go away?** A letter must perhaps be kept for ten years, a log for 30 days. Write it down for each kind of data, and let a program do the deleting.

When a patient says "please delete my data", you have to find all copies. This is where it pays off to have few of them: the database, the search, the cache, the backups, the other companies that got it. For the backups, there is usually no single deleting. They go away by themselves after, say, 30 days, and you tell the patient so. (Or throw away the [key](02-envelope-encryption-key-hierarchy-and-rotation.md#changing-the-main-key).)
