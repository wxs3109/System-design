# A key for the keys

The program encrypts each letter before it saves it. So where is the key? If it lies in the same database, the thief gets both. And what if you want to change it one day?

## One key for everything is a bad idea

There are 10 million letters. If all of them have the same key, and it is stolen, all of them are open. If you want to change it, you have to load all 10 million letters, open them, and close them again.

So do it in two steps:

1. Each letter gets **its own key**, a new random one. With it, the letter is encrypted.
2. This small key is itself encrypted, with a **main key**. The result is saved next to the letter.

| letter | encrypted text | its key, encrypted with the main key |
|---|---|---|
| 501 | `9f2c…` | `a71e…` |
| 502 | `03bb…` | `e58d…` |

This is called **envelope encryption**. The small key lies in an envelope, and only the main key opens it.

The **main key** never comes out of a special service, the key service (KMS). You cannot load it, not even as an administrator. You can only ask: "Please close this envelope for me", or "Please open it."

To read letter 501, the program sends `a71e…` to the key service, gets the small key back, and opens the letter by itself. The letter, which may be large, never goes to the key service.

Now somebody steals the whole database, with all backups. He has the letters and the envelopes, and he can open nothing. He would also have to be able to ask the key service. And there, each question is written down. If one program suddenly wants to open 100,000 envelopes, you see it.

A practical point: the key service is a bit slow, and it costs money for each question. So a program may remember a small key for some minutes.

## Changing the main key

Keys should be changed from time to time, for example once a year. Now it is easy.

The key service makes main key number 2. New envelopes are closed with number 2. The old ones have a note "number 1", and number 1 can still *open*. So nothing has to be done at once.

If you want to get rid of number 1, open each envelope and close it again with number 2. That is 10 million times 32 bytes, and not 10 million letters. The letters themselves are not touched.

But be careful: **if you delete number 1 too early, everything that still has an envelope with number 1 is lost for ever.** So first count: how many are left?

This danger can also be useful. A doctor's office leaves the website, and all its data must be deleted, also in the backups of the last year. It is hard to take single letters out of a hundred old backups. But if each office has *its own* main key, delete this one key. All its letters, in all backups, are noise from then on.

It only works if no plain text is left somewhere else, for example in a search index or in a log.
